import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../database/prisma.service';
import { LogTeamFollowupDto, CreateUserDto, UpdateUserDto } from './dto/team.dto';
import { UserRole, FollowupStatus } from '@prisma/client';

const ROLE_CODE_PREFIX: Record<UserRole, string> = {
  ADMIN: 'ADM',
  OPS_MANAGER: 'OPS',
  SALESPERSON: 'SLS',
  PORTAL_USER: 'PRT',
  MATERIAL_MANAGER: 'MAT',
  STOCK_MANAGER: 'STK',
  FABRICATION_TEAM: 'FAB',
  WIRING_TEAM: 'WIR',
  INSTALLATION_TEAM: 'INS',
  ACCOUNTANT: 'ACC',
  SERVICE_TECH: 'SVC',
};

@Injectable()
export class TeamService {
  constructor(private readonly prisma: PrismaService) { }

  async getTeamTracker() {
    const now = new Date();
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const members = await this.prisma.user.findMany({
      where: {
        isActive: true,
        role: { not: UserRole.ADMIN },
      },
      select: {
        id: true,
        fullName: true,
        phone: true,
        role: true,
        createdFollowups: {
          where: { status: { in: [FollowupStatus.ON_TRACK, FollowupStatus.DELAYED] } },
          orderBy: { committedDate: 'asc' },
          take: 1,
          include: {
            inquiry: { select: { followupId: true, customerName: true } },
          },
        },
      },
    });

    const formattedList = members.map((m) => {
      const activeTask = m.createdFollowups[0];
      let statusTag = 'ON_TRACK';
      let dueLabel = 'On track';

      if (activeTask) {
        const committed = new Date(activeTask.committedDate);
        if (committed < now) {
          statusTag = 'OVERDUE';
          dueLabel = 'Overdue';
        } else if (committed <= endOfToday) {
          statusTag = 'DUE_TODAY';
          dueLabel = 'Today';
        } else {
          const daysLeft = Math.ceil((committed.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
          dueLabel = `${daysLeft} days`;
        }
      }

      return {
        id: m.id,
        fullName: m.fullName,
        phone: m.phone,
        role: m.role,
        currentTask: activeTask
          ? `${activeTask.description.slice(0, 50)} (${activeTask.inquiry.followupId})`
          : 'No active tasks',
        statusTag,
        dueLabel,
      };
    });

    const overdueCount = formattedList.filter((m) => m.statusTag === 'OVERDUE').length;
    const dueTodayCount = formattedList.filter((m) => m.statusTag === 'DUE_TODAY').length;
    const onTrackCount = formattedList.filter((m) => m.statusTag === 'ON_TRACK').length;

    return {
      summary: `${overdueCount} OVERDUE · ${dueTodayCount} DUE TODAY · ${onTrackCount} ON TRACK`,
      overdueCount,
      dueTodayCount,
      onTrackCount,
      members: formattedList,
    };
  }

  async getMemberDetail(memberId: string) {
    const member = await this.prisma.user.findUnique({
      where: { id: memberId },
      select: {
        id: true,
        fullName: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
        assignedInquiries: {
          include: {
            followups: { orderBy: { createdAt: 'desc' }, take: 5 },
          },
          orderBy: { updatedAt: 'desc' },
        },
        createdFollowups: {
          orderBy: { committedDate: 'asc' },
          take: 50,
          include: {
            inquiry: {
              select: {
                id: true,
                followupId: true,
                customerName: true,
                city: true,
                requestedKw: true,
                currentStage: true,
                updatedAt: true,
              },
            },
          },
        },
      },
    });
    if (!member) throw new NotFoundException('Team member not found.');

    const now = new Date();
    const projectMap = new Map<string, any>();

    for (const f of member.createdFollowups) {
      if (!f.inquiry) continue;
      const pid = f.inquiry.followupId;
      if (!projectMap.has(pid)) {
        const isDone = f.status === FollowupStatus.DONE || f.inquiry.currentStage === 'COMPLETED';
        const isOverdue = !isDone && (f.isOverdue || new Date(f.committedDate) < now);
        projectMap.set(pid, {
          inquiryId: f.inquiry.id,
          followupId: pid,
          customerName: f.inquiry.customerName,
          city: f.inquiry.city,
          requestedKw: Number(f.inquiry.requestedKw),
          currentStage: f.inquiry.currentStage,
          memberStage: f.stage,
          stageStatus: isDone ? 'COMPLETED' : isOverdue ? 'DUE' : 'PENDING',
          committedDate: f.committedDate,
          followups: [],
        });
      }
      projectMap.get(pid).followups.push({
        id: f.id,
        stage: f.stage,
        status: f.status,
        description: f.description,
        committedDate: f.committedDate,
        isOverdue: f.isOverdue,
        createdAt: f.createdAt,
      });
    }

    for (const inq of member.assignedInquiries) {
      const pid = inq.followupId;
      if (!projectMap.has(pid)) {
        const isDone = inq.currentStage === 'COMPLETED' || inq.currentStage === 'DEAL_CLOSED';
        projectMap.set(pid, {
          inquiryId: inq.id,
          followupId: pid,
          customerName: inq.customerName,
          city: inq.city,
          requestedKw: Number(inq.requestedKw),
          currentStage: inq.currentStage,
          memberStage: inq.currentStage,
          stageStatus: isDone ? 'COMPLETED' : 'PENDING',
          committedDate: inq.updatedAt,
          followups: inq.followups,
        });
      }
    }

    const allProjects = Array.from(projectMap.values());
    const activeProjects = allProjects.filter((p) => p.stageStatus !== 'COMPLETED');
    const completedProjects = allProjects.filter((p) => p.stageStatus === 'COMPLETED');

    return {
      id: member.id,
      fullName: member.fullName,
      phone: member.phone,
      role: member.role,
      isActive: member.isActive,
      activeProjects,
      completedProjects,
      createdFollowups: member.createdFollowups,
    };
  }

  async logTeamFollowup(dto: LogTeamFollowupDto, managerUserId: string) {
    const member = await this.prisma.user.findUnique({
      where: { id: dto.teamMemberId },
    });
    if (!member) throw new NotFoundException('Team member not found.');

    // Find latest active followup by this member and update it
    const activeFollowup = await this.prisma.followupLog.findFirst({
      where: {
        createdById: dto.teamMemberId,
        status: { in: [FollowupStatus.ON_TRACK, FollowupStatus.DELAYED] },
      },
      orderBy: { committedDate: 'asc' },
    });

    if (activeFollowup) {
      return this.prisma.followupLog.update({
        where: { id: activeFollowup.id },
        data: {
          status: dto.status,
          description: `${activeFollowup.description} | Update: ${dto.whatTheySaid}`,
          committedDate: new Date(dto.newCommittedDate),
          isOverdue: false,
        },
      });
    }

    return { message: 'Follow-up recorded successfully.' };
  }

  private async generatePermanentCode(role: UserRole): Promise<string> {
    const prefix = ROLE_CODE_PREFIX[role] || 'USR';
    const existing = await this.prisma.user.findMany({
      where: { employeeCode: { startsWith: `${prefix}-` } },
      select: { employeeCode: true },
    });
    let maxNum = 0;
    for (const row of existing) {
      const part = (row.employeeCode || '').split('-')[1];
      const num = parseInt(part || '0', 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
    return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
  }

  async listUsers() {
    const users = await this.prisma.user.findMany({
      orderBy: [{ createdAt: 'asc' }],
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        phone: true,
        email: true,
        address: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    // Backfill permanent role-based IDs for any existing users missing one
    const result: typeof users = [];
    for (const u of users) {
      if (!u.employeeCode) {
        const code = await this.generatePermanentCode(u.role);
        const updated = await this.prisma.user.update({
          where: { id: u.id },
          data: { employeeCode: code },
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            phone: true,
            email: true,
            address: true,
            role: true,
            isActive: true,
            createdAt: true,
          },
        });
        result.push(updated);
      } else {
        result.push(u);
      }
    }
    return result;
  }

  async createUser(dto: CreateUserDto) {
    const phone = dto.phone.trim();
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (existing) {
      throw new BadRequestException('A user with this phone number already exists.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const pinHash = dto.pin && /^\d{4}$/.test(dto.pin.trim())
      ? await bcrypt.hash(dto.pin.trim(), 12)
      : null;
    const employeeCode = await this.generatePermanentCode(dto.role);

    return this.prisma.user.create({
      data: {
        employeeCode,
        fullName: dto.fullName.trim(),
        phone,
        email: dto.email?.trim() || null,
        address: dto.address?.trim() || null,
        role: dto.role,
        passwordHash,
        pinHash,
        isActive: true,
      },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        phone: true,
        email: true,
        address: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  async updateUser(id: string, dto: UpdateUserDto) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('User not found.');

    if (dto.phone && dto.phone.trim() !== existing.phone) {
      const conflict = await this.prisma.user.findUnique({ where: { phone: dto.phone.trim() } });
      if (conflict) {
        throw new BadRequestException('Another user already uses this phone number.');
      }
    }

    const data: any = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName.trim();
    if (dto.phone !== undefined) data.phone = dto.phone.trim();
    if (dto.email !== undefined) data.email = dto.email.trim() || null;
    if (dto.address !== undefined) data.address = dto.address.trim() || null;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.password && dto.password.trim().length >= 6) {
      data.passwordHash = await bcrypt.hash(dto.password.trim(), 12);
    }
    if (dto.pin && /^\d{4}$/.test(dto.pin.trim())) {
      data.pinHash = await bcrypt.hash(dto.pin.trim(), 12);
    }

    if (!existing.employeeCode) {
      data.employeeCode = await this.generatePermanentCode(dto.role || existing.role);
    }

    return this.prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        phone: true,
        email: true,
        address: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  async deleteUser(id: string, currentAdminId: string) {
    if (id === currentAdminId) {
      throw new BadRequestException('You cannot delete your own active Admin account.');
    }

    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('User not found.');

    await this.prisma.$transaction([
      this.prisma.inquiry.updateMany({
        where: { assignedSalespersonId: id },
        data: { assignedSalespersonId: null },
      }),
      this.prisma.serviceTicket.updateMany({
        where: { assignedTechnicianId: id },
        data: { assignedTechnicianId: null },
      }),
      this.prisma.followupLog.updateMany({
        where: { createdById: id },
        data: { createdById: currentAdminId },
      }),
      this.prisma.notification.deleteMany({
        where: { userId: id },
      }),
      this.prisma.user.delete({
        where: { id },
      }),
    ]);

    return { deleted: true, id };
  }
}

