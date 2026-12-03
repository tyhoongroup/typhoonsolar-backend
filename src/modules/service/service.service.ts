import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { FcmNotificationService } from '../notifications/fcm.service';
import { AssignServiceTechDto, CreateServiceTicketDto, SubmitServiceReportDto } from './dto/service.dto';
import { ProjectStage, TicketStatus, UserRole } from '@prisma/client';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class ServiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fcmService: FcmNotificationService,
  ) {}

  private async generateNextTicketNo(): Promise<string> {
    const count = await this.prisma.serviceTicket.count();
    return `S-${201 + count}`;
  }

  async getTechnicians() {
    return this.prisma.user.findMany({
      where: { role: UserRole.SERVICE_TECH, isActive: true },
      select: { id: true, fullName: true, phone: true },
      orderBy: { fullName: 'asc' },
    });
  }

  async getTickets(user?: { id: string; role: UserRole }) {
    const where: any = {};
    if (user?.role === UserRole.SERVICE_TECH && user?.id) {
      where.OR = [
        { assignedTechnicianId: user.id },
        { assignedTechnicianId: null },
      ];
    }

    return this.prisma.serviceTicket.findMany({
      where,
      include: {
        inquiry: {
          select: { id: true, followupId: true, customerName: true, customerPhone: true, city: true, address: true, requestedKw: true, meterPhase: true },
        },
        assignedTechnician: {
          select: { id: true, fullName: true, phone: true },
        },
      },
      orderBy: [
        { isUrgent: 'desc' },
        { createdAt: 'desc' },
      ],
    });
  }

  async getTicketDetail(id: string) {
    const ticket = await this.prisma.serviceTicket.findFirst({
      where: UUID_REGEX.test(id) ? { OR: [{ id }, { ticketNo: id }] } : { ticketNo: id },
      include: {
        inquiry: true,
        assignedTechnician: { select: { id: true, fullName: true, phone: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Service ticket not found.');
    return ticket;
  }

  async create(dto: CreateServiceTicketDto) {
    const ticketNo = await this.generateNextTicketNo();

    let realInquiryId = '';
    if (dto.inquiryId) {
      const normalized = dto.inquiryId.startsWith('TYP-')
        ? `F-${dto.inquiryId.replace(/^TYP-\d{4}-/, '')}`
        : dto.inquiryId;
      const existing = await this.prisma.inquiry.findFirst({
        where: UUID_REGEX.test(normalized)
          ? { OR: [{ id: normalized }, { followupId: normalized }] }
          : { followupId: normalized },
      });
      if (existing) realInquiryId = existing.id;
    }

    if (!realInquiryId) {
      const count = await this.prisma.inquiry.count();
      const createdInq = await this.prisma.inquiry.create({
        data: {
          followupId: `F-SVC-${count + 1}`,
          customerName: dto.customerName?.trim() || 'Service Customer',
          customerPhone: dto.customerPhone?.trim() || '9825000000',
          city: dto.city?.trim() || 'Gujarat',
          address: dto.address?.trim() || dto.city?.trim() || 'Gujarat',
          requestedKw: dto.requestedKw ?? 5.0,
          meterPhase: 'Single Phase',
          currentStage: ProjectStage.COMPLETED,
        },
      });
      realInquiryId = createdInq.id;
    }

    const ticket = await this.prisma.serviceTicket.create({
      data: {
        ticketNo,
        inquiryId: realInquiryId,
        issueType: dto.issueType,
        description: dto.description,
        isUrgent: dto.isUrgent ?? false,
        repairCost: dto.repairCost ?? undefined,
        daysToResolve: dto.daysToResolve ?? 1,
        assignedTechnicianId: dto.assignedTechnicianId || undefined,
        status: dto.assignedTechnicianId ? TicketStatus.VISIT_SCHEDULED : TicketStatus.LOGGED,
      },
      include: { inquiry: { select: { followupId: true, customerName: true } } },
    });

    await this.fcmService.notifyWorkflowEvent({
      targetRoles: [UserRole.OPS_MANAGER, UserRole.ADMIN],
      title: `New After-Service Inquiry ${ticketNo}: ${dto.issueType}`,
      body: `${ticket.inquiry.customerName} (${ticket.inquiry.followupId}) - Assign service technician.`,
      targetUrl: `/service/assign/${ticketNo}`,
      isUrgent: dto.isUrgent ?? false,
    }).catch(() => {});

    return ticket;
  }

  async assignTechnician(id: string, dto: AssignServiceTechDto) {
    const ticket = await this.prisma.serviceTicket.findFirst({
      where: UUID_REGEX.test(id) ? { OR: [{ id }, { ticketNo: id }] } : { ticketNo: id },
      include: { inquiry: true },
    });
    if (!ticket) throw new NotFoundException('Service ticket not found.');

    let tech = await this.prisma.user.findFirst({
      where: UUID_REGEX.test(dto.technicianId)
        ? { id: dto.technicianId }
        : { phone: dto.technicianId },
    });
    if (!tech) {
      tech = await this.prisma.user.findFirst({ where: { role: UserRole.SERVICE_TECH } });
    }
    if (!tech) throw new NotFoundException('Service technician not found.');

    const updated = await this.prisma.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        assignedTechnicianId: tech.id,
        daysToResolve: dto.daysToResolve ?? ticket.daysToResolve ?? 1,
        status: TicketStatus.VISIT_SCHEDULED,
      },
      include: {
        inquiry: true,
        assignedTechnician: { select: { id: true, fullName: true, phone: true } },
      },
    });

    await this.fcmService.notifyWorkflowEvent({
      targetUserId: tech.id,
      title: `Service Assigned: ${ticket.ticketNo}`,
      body: `${ticket.inquiry.customerName} (${ticket.issueType}) assigned to ${tech.fullName}.`,
      targetUrl: `/service`,
      isUrgent: ticket.isUrgent,
    }).catch(() => {});

    return updated;
  }

  async submitReport(ticketId: string, dto: SubmitServiceReportDto) {
    const ticket = await this.prisma.serviceTicket.update({
      where: { id: ticketId },
      data: {
        partsUsed: dto.partsUsed,
        daysToResolve: dto.daysToResolve || 1,
        isChargeable: dto.isChargeable,
        repairCost: dto.repairCost ?? undefined,
        description: dto.description ?? undefined,
        customerRemark: dto.customerRemark ?? undefined,
        repairPhotos: dto.repairPhotos || [],
        status: TicketStatus.RESOLVED,
        resolvedAt: new Date(),
      },
      include: { inquiry: { select: { followupId: true, customerName: true } } },
    });

    await this.fcmService.notifyWorkflowEvent({
      title: `Service Resolved: ${ticket.ticketNo}`,
      body: `${ticket.inquiry.customerName} (${ticket.inquiry.followupId}) resolved in ${ticket.daysToResolve} day(s).`,
      targetUrl: `/service`,
    }).catch(() => {});

    return ticket;
  }

  async closeTicket(ticketId: string) {
    return this.prisma.serviceTicket.update({
      where: { id: ticketId },
      data: { status: TicketStatus.CLOSED },
    });
  }
}

