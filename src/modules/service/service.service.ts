import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { FcmNotificationService } from '../notifications/fcm.service';
import { CreateServiceTicketDto, SubmitServiceReportDto } from './dto/service.dto';
import { TicketStatus } from '@prisma/client';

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

  async getTickets() {
    return this.prisma.serviceTicket.findMany({
      include: {
        inquiry: {
          select: { id: true, followupId: true, customerName: true, customerPhone: true, city: true },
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
      where: { OR: [{ id }, { ticketNo: id }] },
      include: {
        inquiry: true,
        assignedTechnician: true,
      },
    });
    if (!ticket) throw new NotFoundException('Service ticket not found.');
    return ticket;
  }

  async create(dto: CreateServiceTicketDto) {
    const ticketNo = await this.generateNextTicketNo();

    const ticket = await this.prisma.serviceTicket.create({
      data: {
        ticketNo,
        inquiryId: dto.inquiryId,
        issueType: dto.issueType,
        description: dto.description,
        isUrgent: dto.isUrgent ?? false,
        repairCost: dto.repairCost ?? undefined,
        daysToResolve: dto.daysToResolve ?? 1,
        assignedTechnicianId: dto.assignedTechnicianId,
        status: TicketStatus.LOGGED,
      },
      include: { inquiry: { select: { followupId: true, customerName: true } } },
    });

    await this.fcmService.notifyWorkflowEvent({
      title: `Service Ticket ${ticketNo}: ${dto.issueType}`,
      body: `${ticket.inquiry.customerName} (${ticket.inquiry.followupId}) - ${dto.description || dto.issueType}`,
      targetUrl: `/service`,
      isUrgent: dto.isUrgent ?? false,
    }).catch(() => {});

    return ticket;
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

