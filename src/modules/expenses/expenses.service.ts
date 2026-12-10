import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateExpenseDto, UpdateExpenseDto } from './dto/expenses.dto';

@Injectable()
export class ExpensesService {
  constructor(private readonly prisma: PrismaService) {}

  private async generateExpenseCode(): Promise<string> {
    const existing = await this.prisma.officeExpense.findMany({
      select: { expenseCode: true },
    });
    let maxNum = 0;
    for (const row of existing) {
      const part = (row.expenseCode || '').split('-')[1];
      const num = parseInt(part || '0', 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
    return `EXP-${String(maxNum + 1).padStart(3, '0')}`;
  }

  async listExpenses(params: { month?: string; category?: string; search?: string }) {
    const where: any = {};

    if (params.month && /^\d{4}-\d{2}$/.test(params.month)) {
      const [year, month] = params.month.split('-').map(Number);
      const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
      const end = new Date(Date.UTC(year, month, 1, 0, 0, 0));
      where.expenseDate = { gte: start, lt: end };
    }

    if (params.category && params.category !== 'ALL') {
      where.category = params.category;
    }

    if (params.search && params.search.trim()) {
      const q = params.search.trim();
      where.OR = [
        { expenseCode: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
        { vendorName: { contains: q, mode: 'insensitive' } },
        { category: { contains: q, mode: 'insensitive' } },
      ];
    }

    const items = await this.prisma.officeExpense.findMany({
      where,
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        createdBy: {
          select: { id: true, fullName: true, employeeCode: true },
        },
      },
    });

    const totalAmount = items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const cashAmount = items
      .filter((i) => i.paymentMode === 'CASH')
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const digitalAmount = totalAmount - cashAmount;

    const categoryTotals: Record<string, number> = {};
    for (const item of items) {
      categoryTotals[item.category] = (categoryTotals[item.category] || 0) + Number(item.amount || 0);
    }

    return {
      items,
      summary: {
        count: items.length,
        totalAmount,
        cashAmount,
        digitalAmount,
        categoryTotals,
      },
    };
  }

  async createExpense(dto: CreateExpenseDto, createdById: string) {
    const expenseCode = await this.generateExpenseCode();
    return this.prisma.officeExpense.create({
      data: {
        expenseCode,
        title: dto.title.trim(),
        category: dto.category.trim(),
        amount: dto.amount,
        paymentMode: (dto.paymentMode || 'CASH').trim().toUpperCase(),
        vendorName: dto.vendorName?.trim() || null,
        expenseDate: dto.expenseDate ? new Date(dto.expenseDate) : new Date(),
        receiptUrl: dto.receiptUrl?.trim() || null,
        notes: dto.notes?.trim() || null,
        createdById,
      },
      include: {
        createdBy: {
          select: { id: true, fullName: true, employeeCode: true },
        },
      },
    });
  }

  async updateExpense(id: string, dto: UpdateExpenseDto) {
    const existing = await this.prisma.officeExpense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Expense record not found.');

    const data: any = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.category !== undefined) data.category = dto.category.trim();
    if (dto.amount !== undefined) data.amount = dto.amount;
    if (dto.paymentMode !== undefined) data.paymentMode = dto.paymentMode.trim().toUpperCase();
    if (dto.vendorName !== undefined) data.vendorName = dto.vendorName.trim() || null;
    if (dto.expenseDate !== undefined) data.expenseDate = new Date(dto.expenseDate);
    if (dto.receiptUrl !== undefined) data.receiptUrl = dto.receiptUrl.trim() || null;
    if (dto.notes !== undefined) data.notes = dto.notes.trim() || null;

    return this.prisma.officeExpense.update({
      where: { id },
      data,
      include: {
        createdBy: {
          select: { id: true, fullName: true, employeeCode: true },
        },
      },
    });
  }

  async deleteExpense(id: string) {
    const existing = await this.prisma.officeExpense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Expense record not found.');

    await this.prisma.officeExpense.delete({ where: { id } });
    return { deleted: true, id };
  }
}
