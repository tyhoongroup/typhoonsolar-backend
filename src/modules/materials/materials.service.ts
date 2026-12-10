import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { FcmNotificationService } from '../notifications/fcm.service';
import { PlanMaterialDto, UploadUnloadProofDto } from './dto/material.dto';
import { ProjectStage, FollowupStatus, UserRole } from '@prisma/client';
import { WhatsAppTemplates } from '../../shared';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class MaterialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fcmService: FcmNotificationService,
  ) {}

  private getInquiryWhere(inquiryId: string) {
    if (!inquiryId) return { followupId: '__none__' };
    const normalized = inquiryId.startsWith('TYP-')
      ? `F-${inquiryId.replace(/^TYP-\d{4}-/, '')}`
      : inquiryId;
    if (UUID_REGEX.test(normalized)) {
      return { OR: [{ id: normalized }, { followupId: normalized }] };
    }
    return { followupId: normalized };
  }

  private async resolveStaffId(userId?: string | null, fallbackId?: string | null): Promise<string> {
    if (userId && UUID_REGEX.test(userId)) {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (user) return user.id;
    }
    if (fallbackId && UUID_REGEX.test(fallbackId)) {
      const fallbackUser = await this.prisma.user.findUnique({ where: { id: fallbackId } });
      if (fallbackUser) return fallbackUser.id;
    }
    const defaultUser = await this.prisma.user.findFirst();
    return defaultUser?.id || userId || '';
  }

  async getQueue() {
    return this.prisma.inquiry.findMany({
      where: {
        currentStage: {
          in: [
            ProjectStage.SR_NUMBER_ISSUED,
            ProjectStage.MATERIAL_PLANNED,
            ProjectStage.MATERIAL_UNLOADED,
            ProjectStage.INSTALLATION_DONE,
          ],
        },
      },
      include: {
        assignedSalesperson: { select: { fullName: true, phone: true } },
        materialDispatch: true,
        quotation: { select: { bomItems: true, quotationNo: true } },
        installationJob: true,
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async plan(dto: PlanMaterialDto, storeUserId: string) {
    const inquiry = await this.prisma.inquiry.findFirst({
      where: this.getInquiryWhere(dto.inquiryId),
    });

    if (!inquiry) {
      throw new NotFoundException('Inquiry not found.');
    }

    const realInquiryId = inquiry.id;
    const staffId = await this.resolveStaffId(storeUserId, inquiry.assignedSalespersonId);

    const saved = await this.prisma.$transaction(async (tx) => {
      const existingDispatch = await tx.materialDispatch.findUnique({
        where: { inquiryId: realInquiryId },
      });

      // Delta-based stock deduction: restore previous BOM qty & deduct new BOM qty
      const prevBom = Array.isArray(existingDispatch?.bomItems) ? (existingDispatch.bomItems as any[]) : [];
      const nextBom = Array.isArray(dto.bomItems) ? (dto.bomItems as any[]) : [];
      if (prevBom.length > 0 || nextBom.length > 0) {
        const allInventory = await tx.inventoryItem.findMany();
        const deltaByInvId = new Map<string, number>();

        const resolveInvId = (item: any): string | null => {
          if (item?.inventoryId) {
            const byId = allInventory.find((inv) => inv.id === item.inventoryId);
            if (byId) return byId.id;
          }
          const rawName = String(item?.name || item?.itemName || '').trim().toLowerCase();
          if (!rawName) return null;
          const exact = allInventory.find((inv) => inv.name.trim().toLowerCase() === rawName);
          return exact?.id || null;
        };

        for (const p of prevBom) {
          const invId = resolveInvId(p);
          const qty = Number(p?.quantity ?? p?.qty ?? 0);
          if (invId && qty > 0) {
            deltaByInvId.set(invId, (deltaByInvId.get(invId) || 0) - qty);
          }
        }
        for (const n of nextBom) {
          const invId = resolveInvId(n);
          const qty = Number(n?.quantity ?? n?.qty ?? 0);
          if (invId && qty > 0) {
            deltaByInvId.set(invId, (deltaByInvId.get(invId) || 0) + qty);
          }
        }

        for (const [invId, netDeduct] of deltaByInvId.entries()) {
          if (netDeduct === 0) continue;
          const inv = allInventory.find((i) => i.id === invId);
          if (!inv) continue;
          await tx.inventoryItem.update({
            where: { id: invId },
            data: { stockQty: Math.max(0, inv.stockQty - netDeduct) },
          });
        }
      }

      const dispatch = await tx.materialDispatch.upsert({
        where: { inquiryId: realInquiryId },
        update: {
          challanNo: dto.challanNo ?? undefined,
          bomItems: dto.bomItems ?? undefined,
          inverterSerialNo: dto.inverterSerialNo,
          panelSerialNumbers: dto.panelSerialNumbers,
          scheduledUnloadDate: new Date(dto.scheduledUnloadDate),
          amountDueOnUnload: dto.amountDueOnUnload,
        },
        create: {
          inquiryId: realInquiryId,
          challanNo: dto.challanNo ?? `CH-${inquiry.followupId}`,
          bomItems: dto.bomItems ?? undefined,
          inverterSerialNo: dto.inverterSerialNo,
          panelSerialNumbers: dto.panelSerialNumbers,
          scheduledUnloadDate: new Date(dto.scheduledUnloadDate),
          amountDueOnUnload: dto.amountDueOnUnload,
        },
      });

      await tx.followupLog.create({
        data: {
          inquiryId: realInquiryId,
          createdById: staffId,
          stage: ProjectStage.MATERIAL_PLANNED,
          status: FollowupStatus.ON_TRACK,
          description: `Challan/BOM planned. Delivery scheduled for ${new Date(dto.scheduledUnloadDate).toLocaleDateString('en-IN')}. Amount due: ₹${dto.amountDueOnUnload.toLocaleString('en-IN')}.`,
          committedDate: new Date(dto.scheduledUnloadDate),
        },
      });

      await tx.inquiry.update({
        where: { id: realInquiryId },
        data: { currentStage: ProjectStage.MATERIAL_PLANNED },
      });

      return dispatch;
    });

    await this.fcmService.notifyWorkflowEvent({
      title: `Material Challan Planned: ${inquiry.followupId}`,
      body: `Challan & delivery scheduled for ${inquiry.customerName}.`,
      targetUrl: `/material/projects/${inquiry.followupId}`,
    }).catch(() => {});

    return saved;
  }

  async uploadUnloadProof(dto: UploadUnloadProofDto, storeUserId: string) {
    let inquiry = await this.prisma.inquiry.findFirst({
      where: this.getInquiryWhere(dto.inquiryId),
    });
    if (!inquiry) {
      throw new NotFoundException('Inquiry not found.');
    }

    const realInquiryId = inquiry.id;
    const staffId = await this.resolveStaffId(storeUserId, inquiry.assignedSalespersonId);

    const unloadDate = dto.actualUnloadedDate ? new Date(dto.actualUnloadedDate) : new Date();

    const dispatch = await this.prisma.$transaction(async (tx) => {
      const savedDispatch = await tx.materialDispatch.upsert({
        where: { inquiryId: realInquiryId },
        update: {
          actualUnloadedDate: unloadDate,
          unloadPhotos: dto.unloadPhotos,
        },
        create: {
          inquiryId: realInquiryId,
          scheduledUnloadDate: unloadDate,
          amountDueOnUnload: 0,
          actualUnloadedDate: unloadDate,
          unloadPhotos: dto.unloadPhotos,
        },
      });

      await tx.followupLog.create({
        data: {
          inquiryId: realInquiryId,
          createdById: staffId,
          stage: ProjectStage.MATERIAL_UNLOADED,
          status: FollowupStatus.DONE,
          description: `Materials safely unloaded on site. Photos uploaded. Ready for fabrication & wiring teams.`,
          committedDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        },
      });

      await tx.inquiry.update({
        where: { id: realInquiryId },
        data: { currentStage: ProjectStage.MATERIAL_UNLOADED },
      });

      return savedDispatch;
    });

    // Notify Accounts, Fabrication, Wiring, and Ops Manager
    await this.fcmService.notifyWorkflowEvent({
      targetRoles: [UserRole.ACCOUNTANT],
      title: `Material Unloaded: Collect Payment (${inquiry.followupId})`,
      body: `Materials unloaded for ${inquiry.customerName}. Please collect unload milestone payment.`,
      targetUrl: `/payments/projects/${inquiry.followupId}`,
    });

    await this.fcmService.notifyWorkflowEvent({
      targetRoles: [UserRole.FABRICATION_TEAM, UserRole.WIRING_TEAM, UserRole.INSTALLATION_TEAM],
      title: `Site Ready for Installation (${inquiry.followupId})`,
      body: `Materials unloaded at ${inquiry.customerName} (${inquiry.city}). Ready for fabrication & wiring.`,
      targetUrl: `/fabrication`,
    });

    return dispatch;
  }

  async getWhatsAppUnloadPreview(inquiryId: string) {
    const inquiry = await this.prisma.inquiry.findFirst({
      where: this.getInquiryWhere(inquiryId),
      include: { materialDispatch: true },
    });
    if (!inquiry || !inquiry.materialDispatch) {
      throw new NotFoundException('Inquiry or material dispatch record not found.');
    }

    const dateStr = inquiry.materialDispatch.scheduledUnloadDate
      ? new Date(inquiry.materialDispatch.scheduledUnloadDate).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : 'scheduled date';

    const whatsappUrl = WhatsAppTemplates.buildMaterialUnloadMessage({
      customerPhone: inquiry.customerPhone,
      customerName: inquiry.customerName,
      unloadDate: dateStr,
      amountDue: Number(inquiry.materialDispatch.amountDueOnUnload),
    });

    return {
      customerName: inquiry.customerName,
      customerPhone: inquiry.customerPhone,
      unloadDate: dateStr,
      amountDue: Number(inquiry.materialDispatch.amountDueOnUnload),
      whatsappUrl,
    };
  }

  async verifyInstallation(inquiryId: string, userId: string) {
    const inquiry = await this.prisma.inquiry.findFirst({
      where: this.getInquiryWhere(inquiryId),
    });
    if (!inquiry) throw new NotFoundException('Inquiry not found.');

    const staffId = await this.resolveStaffId(userId, inquiry.assignedSalespersonId);

    const log = await this.prisma.$transaction(async (tx) => {
      await tx.materialDispatch.updateMany({
        where: { inquiryId: inquiry.id },
        data: { isInstallVerified: true, installVerifiedAt: new Date() },
      });

      return tx.followupLog.create({
        data: {
          inquiryId: inquiry.id,
          createdById: staffId,
          stage: ProjectStage.INSTALLATION_DONE,
          status: FollowupStatus.DONE,
          description: 'Installation roof photos verified by Material Planning & Warehouse lead. Quality check passed.',
          committedDate: new Date(),
        },
      });
    });

    await this.fcmService.notifyWorkflowEvent({
      title: `Installation Verified: ${inquiry.followupId}`,
      body: `Material Planning verified installation photos for ${inquiry.customerName}.`,
      targetUrl: `/material/projects/${inquiry.followupId}`,
    }).catch(() => {});

    return log;
  }
}

