import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { FcmNotificationService } from '../notifications/fcm.service';
import { UpdateJobProofDto } from './dto/installation.dto';
import { ProjectStage, FollowupStatus, UserRole } from '@prisma/client';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class InstallationsService {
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

  async getTodayJobs() {
    return this.prisma.inquiry.findMany({
      where: {
        currentStage: {
          in: [ProjectStage.MATERIAL_UNLOADED, ProjectStage.INSTALLATION_DONE],
        },
      },
      include: {
        installationJob: true,
        materialDispatch: true,
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async getJobDetail(inquiryId: string) {
    const inquiry = await this.prisma.inquiry.findFirst({
      where: this.getInquiryWhere(inquiryId),
      include: {
        installationJob: true,
        materialDispatch: true,
        documents: true,
      },
    });
    if (!inquiry) throw new NotFoundException('Inquiry not found.');
    return inquiry;
  }

  async markArrived(inquiryId: string, type: 'fabrication' | 'wiring', techUserId: string) {
    const inquiry = await this.prisma.inquiry.findFirst({
      where: this.getInquiryWhere(inquiryId),
    });
    if (!inquiry) throw new NotFoundException('Inquiry not found.');

    const now = new Date();
    const field = type === 'fabrication' ? { fabricationArrivedAt: now } : { wiringArrivedAt: now };

    const job = await this.prisma.installationJob.upsert({
      where: { inquiryId: inquiry.id },
      update: field,
      create: {
        inquiryId: inquiry.id,
        ...field,
      },
    });

    await this.fcmService.notifyWorkflowEvent({
      title: `${type === 'fabrication' ? 'Fabrication' : 'Wiring'} Team Arrived: ${inquiry.followupId}`,
      body: `Team arrived at ${inquiry.customerName} (${inquiry.city}).`,
      targetUrl: `/${type}/projects/${inquiry.followupId}`,
    }).catch(() => {});

    return job;
  }

  async updateJobProof(dto: UpdateJobProofDto, techUserId: string) {
    const inquiry = await this.prisma.inquiry.findFirst({
      where: this.getInquiryWhere(dto.inquiryId || ''),
      include: { installationJob: true },
    });
    if (!inquiry) throw new NotFoundException('Inquiry not found.');

    const realInquiryId = inquiry.id;
    const staffId = await this.resolveStaffId(techUserId, inquiry.assignedSalespersonId);
    const existing = inquiry.installationJob;

    const mergedStructureDone = dto.structureDone ?? existing?.structureDone ?? false;
    const mergedPanelsMounted = dto.panelsMounted ?? existing?.panelsMounted ?? false;
    const mergedWiringDone = dto.wiringDone ?? existing?.wiringDone ?? false;
    const mergedEarthingDone = dto.earthingSystemCheck ?? existing?.earthingSystemCheck ?? false;

    const isFabricationComplete = dto.type === 'fabrication' && mergedStructureDone;
    const isWiringComplete =
      dto.type === 'wiring' && mergedPanelsMounted && mergedWiringDone && mergedEarthingDone;
    const isAllCompleted =
      mergedStructureDone && mergedPanelsMounted && mergedWiringDone && mergedEarthingDone;

    const job = await this.prisma.$transaction(async (tx) => {
      const data: any = {};
      if (dto.structureDone !== undefined) data.structureDone = dto.structureDone;
      if (dto.noOfBlocks !== undefined) data.noOfBlocks = dto.noOfBlocks;
      if (dto.structurePhotos) data.structurePhotos = dto.structurePhotos;
      if (dto.panelsMounted !== undefined) data.panelsMounted = dto.panelsMounted;
      if (dto.wiringDone !== undefined) data.wiringDone = dto.wiringDone;
      if (dto.earthingSystemCheck !== undefined) data.earthingSystemCheck = dto.earthingSystemCheck;
      if (dto.wiringPhotos) data.wiringPhotos = dto.wiringPhotos;
      if (dto.earthingPhotos) data.earthingPhotos = dto.earthingPhotos;
      if (dto.inverterPhotos) data.inverterPhotos = dto.inverterPhotos;
      if (dto.installedInverterSerial) data.installedInverterSerial = dto.installedInverterSerial;
      if (dto.installedPanelSerials) data.installedPanelSerials = dto.installedPanelSerials;

      if (isFabricationComplete && !existing?.fabricationCompletedAt) {
        data.fabricationCompletedAt = new Date();
      }
      if (isWiringComplete && !existing?.wiringCompletedAt) {
        data.wiringCompletedAt = new Date();
      }
      if (isAllCompleted) {
        data.completedAt = new Date();
      }

      const savedJob = await tx.installationJob.upsert({
        where: { inquiryId: realInquiryId },
        update: data,
        create: {
          inquiryId: realInquiryId,
          ...data,
        },
      });

      if (isFabricationComplete) {
        await tx.followupLog.create({
          data: {
            inquiryId: realInquiryId,
            createdById: staffId,
            stage: inquiry.currentStage,
            status: FollowupStatus.DONE,
            description: `Fabrication / structure installation completed with proof photos.`,
            committedDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
          },
        });
      }

      if (isAllCompleted || isWiringComplete) {
        await tx.inquiry.update({
          where: { id: realInquiryId },
          data: { currentStage: ProjectStage.INSTALLATION_DONE },
        });

        await tx.followupLog.create({
          data: {
            inquiryId: realInquiryId,
            createdById: staffId,
            stage: ProjectStage.INSTALLATION_DONE,
            status: FollowupStatus.DONE,
            description: `Installation completed (structure, panels, wiring & earthing). Ready for GEB net-meter file.`,
            committedDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
          },
        });
      }

      return savedJob;
    });

    if (isFabricationComplete) {
      await this.fcmService.notifyWorkflowEvent({
        targetRoles: [UserRole.WIRING_TEAM],
        title: `Fabrication Done: ${inquiry.followupId}`,
        body: `Structure work done for ${inquiry.customerName}. Ready for wiring.`,
        targetUrl: `/wiring/projects/${inquiry.followupId}`,
      }).catch(() => {});

      await this.fcmService.notifyWorkflowEvent({
        targetRoles: [UserRole.MATERIAL_MANAGER],
        title: `Fabrication Done: ${inquiry.followupId}`,
        body: `Fabrication photos uploaded for ${inquiry.customerName}.`,
        targetUrl: `/material/projects/${inquiry.followupId}`,
      }).catch(() => {});
    }

    if (isAllCompleted || isWiringComplete) {
      await this.fcmService.notifyWorkflowEvent({
        targetRoles: [UserRole.PORTAL_USER],
        title: `Installation Done: ${inquiry.followupId}`,
        body: `Installation completed for ${inquiry.customerName}. Portal team can prepare meter file.`,
        targetUrl: `/portal/projects/${inquiry.followupId}`,
      }).catch(() => {});

      await this.fcmService.notifyWorkflowEvent({
        targetRoles: [UserRole.MATERIAL_MANAGER],
        title: `Wiring & Installation Done: ${inquiry.followupId}`,
        body: `Wiring & installation photos uploaded for ${inquiry.customerName}. Ready for Step 4 approval.`,
        targetUrl: `/material/projects/${inquiry.followupId}`,
      }).catch(() => {});
    }

    return job;
  }
}

