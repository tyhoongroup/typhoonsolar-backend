import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { SubmitFeedbackDto } from './dto/customer.dto';
import { ProjectStage, PaymentStatus } from '@prisma/client';

@Injectable()
export class CustomerService {
  constructor(private readonly prisma: PrismaService) {}

  private mapStageToNumber(stage: ProjectStage): { step: number; percentage: number; label: string } {
    switch (stage) {
      case ProjectStage.INQUIRY_RECEIVED:
        return { step: 1, percentage: 7, label: 'Inquiry Received' };
      case ProjectStage.SITE_VISIT_PLANNED:
        return { step: 2, percentage: 13, label: 'Site Visit Planned' };
      case ProjectStage.QUOTATION_SENT:
        return { step: 3, percentage: 20, label: 'Quotation Sent' };
      case ProjectStage.DEAL_CLOSED:
        return { step: 4, percentage: 27, label: 'Deal Closed & KYC' };
      case ProjectStage.GOVT_DOCS_SUBMITTED:
        return { step: 5, percentage: 33, label: 'Govt Portal Docs Submitted' };
      case ProjectStage.SR_NUMBER_ISSUED:
        return { step: 6, percentage: 40, label: 'SR Number Issued' };
      case ProjectStage.MATERIAL_PLANNED:
        return { step: 7, percentage: 47, label: 'Material Planned' };
      case ProjectStage.MATERIAL_UNLOADED:
        return { step: 8, percentage: 53, label: 'Material Delivered on Site' };
      case ProjectStage.INSTALLATION_DONE:
        return { step: 9, percentage: 60, label: 'Installation Done' };
      case ProjectStage.METER_FILE_SUBMITTED:
        return { step: 10, percentage: 67, label: 'Meter File Submitted' };
      case ProjectStage.METER_STARTED:
        return { step: 11, percentage: 73, label: 'Net Meter Started' };
      case ProjectStage.SUBSIDY_CLAIMED:
        return { step: 12, percentage: 80, label: 'Subsidy Claimed' };
      case ProjectStage.SUBSIDY_DISBURSED:
        return { step: 13, percentage: 87, label: 'Subsidy Disbursed' };
      case ProjectStage.SUBSIDY_RECEIVED:
        return { step: 14, percentage: 93, label: 'Subsidy Received' };
      case ProjectStage.COMPLETED:
        return { step: 15, percentage: 100, label: 'Project Completed' };
      default:
        return { step: 1, percentage: 7, label: 'In progress' };
    }
  }

  async trackProject(token: string) {
    const inquiry = await this.prisma.inquiry.findUnique({
      where: { customerAccessToken: token },
      include: {
        quotation: true,
        payments: { orderBy: { dueDate: 'asc' } },
        feedback: true,
        portalApplication: true,
        assignedSalesperson: { select: { fullName: true, phone: true } },
        documents: true,
      },
    });
    if (!inquiry) throw new NotFoundException('Project link invalid or expired.');

    const stageInfo = this.mapStageToNumber(inquiry.currentStage);

    const totalPaid = inquiry.payments
      .filter((p) => p.status === PaymentStatus.PAID)
      .reduce((sum, p) => sum + Number(p.amount), 0);

    const totalPending = inquiry.payments
      .filter((p) => p.status !== PaymentStatus.PAID)
      .reduce((sum, p) => sum + Number(p.amount), 0);

    return {
      id: inquiry.id,
      followupId: inquiry.followupId,
      customerName: inquiry.customerName,
      city: inquiry.city,
      address: inquiry.address || null,
      requestedKw: Number(inquiry.requestedKw),
      meterPhase: inquiry.meterPhase,
      stageNumber: stageInfo.step,
      totalStages: 15,
      progressPercentage: stageInfo.percentage,
      currentStageLabel: stageInfo.label,
      currentStage: inquiry.currentStage,
      dealAmount: Number(inquiry.dealAmount || 0),
      totalPaid,
      totalPending,
      hasFeedback: !!inquiry.feedback,
      srNumber: inquiry.portalApplication?.srNumber || null,
      activeQuery: inquiry.portalApplication?.subsidyQueryDesc || null,
      salespersonName: inquiry.assignedSalesperson?.fullName || 'Typhoon Executive',
      salespersonPhone: inquiry.assignedSalesperson?.phone || '9898950959',
      quotation: inquiry.quotation
        ? {
            quotationNo: inquiry.quotation.quotationNo,
            panelBrand: inquiry.quotation.panelBrand,
            panelTech: inquiry.quotation.panelTech,
            panelWattage: inquiry.quotation.panelWattage,
            panelQuantity: inquiry.quotation.panelQuantity,
            inverterBrand: inquiry.quotation.inverterBrand,
            inverterCapacityKw: Number(inquiry.quotation.inverterCapacityKw),
            netCostAfterSubsidy: Number(inquiry.quotation.netCustomerCost),
          }
        : null,
      payments: inquiry.payments.map((p) => ({
        id: p.id,
        title: p.title,
        amount: Number(p.amount),
        status: p.status,
        dueDate: p.dueDate,
        paidAt: p.paidAt,
      })),
      documents: inquiry.documents,
    };
  }

  async getCustomerLedger(token: string) {
    const inquiry = await this.prisma.inquiry.findUnique({
      where: { customerAccessToken: token },
      include: {
        payments: { orderBy: { dueDate: 'asc' } },
      },
    });
    if (!inquiry) throw new NotFoundException('Project link invalid.');

    const totalPaid = inquiry.payments
      .filter((p) => p.status === PaymentStatus.PAID)
      .reduce((sum, p) => sum + Number(p.amount), 0);

    const totalPending = inquiry.payments
      .filter((p) => p.status !== PaymentStatus.PAID)
      .reduce((sum, p) => sum + Number(p.amount), 0);

    return {
      totalPaid,
      totalPending,
      milestones: inquiry.payments.map((p) => ({
        id: p.id,
        title: p.title,
        amount: Number(p.amount),
        status: p.status,
      })),
    };
  }

  async submitFeedback(token: string, dto: SubmitFeedbackDto) {
    const inquiry = await this.prisma.inquiry.findUnique({
      where: { customerAccessToken: token },
    });
    if (!inquiry) throw new NotFoundException('Project link invalid.');

    return this.prisma.customerFeedback.upsert({
      where: { inquiryId: inquiry.id },
      update: {
        rating: dto.rating,
        tags: dto.tags || [],
        comments: dto.comments,
      },
      create: {
        inquiryId: inquiry.id,
        rating: dto.rating,
        tags: dto.tags || [],
        comments: dto.comments,
      },
    });
  }
}

