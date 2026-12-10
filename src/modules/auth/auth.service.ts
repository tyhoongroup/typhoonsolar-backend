import { Injectable, UnauthorizedException, NotFoundException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../database/prisma.service';
import { LoginDto, ChangePasswordDto, ResetPasswordDto, SetPinDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const identifier = (dto.userId || dto.phone || '').trim();
    if (!identifier) {
      throw new BadRequestException('User ID is required.');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { employeeCode: { equals: identifier, mode: 'insensitive' } },
          { phone: identifier },
          { email: { equals: identifier, mode: 'insensitive' } },
        ],
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid User ID or credentials.');
    }

    const secret = dto.password.trim();
    let isMatch = await bcrypt.compare(secret, user.passwordHash);
    if (!isMatch && user.pinHash && /^\d{4}$/.test(secret)) {
      isMatch = await bcrypt.compare(secret, user.pinHash);
    }

    if (!isMatch) {
      throw new UnauthorizedException('Invalid User ID or credentials.');
    }

    const payload = {
      sub: user.id,
      id: user.id,
      phone: user.phone,
      role: user.role,
      fullName: user.fullName,
    };

    const accessToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_ACCESS_SECRET || 'fallback-secret-typhoon',
      expiresIn: process.env.JWT_ACCESS_EXPIRATION || '7d',
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_REFRESH_SECRET || 'fallback-refresh-secret',
      expiresIn: process.env.JWT_REFRESH_EXPIRATION || '30d',
    });

    return {
      user: {
        id: user.id,
        employeeCode: user.employeeCode || null,
        phone: user.phone,
        email: user.email || null,
        address: user.address || null,
        fullName: user.fullName,
        role: user.role,
        hasPin: Boolean(user.pinHash),
      },
      accessToken,
      refreshToken,
    };
  }

  async refreshToken(refreshToken: string) {
    try {
      const payload = this.jwtService.verify(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET || 'fallback-refresh-secret',
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });

      if (!user || !user.isActive) {
        throw new UnauthorizedException('User account no longer active.');
      }

      const newPayload = {
        sub: user.id,
        id: user.id,
        phone: user.phone,
        role: user.role,
        fullName: user.fullName,
      };

      const accessToken = this.jwtService.sign(newPayload, {
        secret: process.env.JWT_ACCESS_SECRET || 'fallback-secret-typhoon',
        expiresIn: '15m',
      });

      return { accessToken };
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');

    const isMatch = await bcrypt.compare(dto.oldPassword, user.passwordHash);
    if (!isMatch) throw new BadRequestException('Incorrect current password.');

    const newHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });

    return { message: 'Password updated successfully.' };
  }

  async resetPasswordByAdmin(targetUserId: string, dto: ResetPasswordDto) {
    const newHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.user.update({
      where: { id: targetUserId },
      data: { passwordHash: newHash },
    });

    return { message: 'User password reset successfully by Admin.' };
  }

  async saveFcmToken(userId: string, fcmToken: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { fcmToken },
    });
    return { message: 'FCM push token registered.' };
  }

  async getLoginProfiles() {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      orderBy: [{ fullName: 'asc' }],
      select: {
        employeeCode: true,
        fullName: true,
        role: true,
        pinHash: true,
      },
    });
    return users
      .filter((u) => Boolean(u.employeeCode))
      .map((u) => ({
        employeeCode: u.employeeCode!,
        fullName: u.fullName,
        role: u.role,
        hasPin: Boolean(u.pinHash),
      }));
  }

  async setPin(userId: string, dto: SetPinDto) {
    const pinHash = await bcrypt.hash(dto.pin.trim(), 12);
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinHash },
    });
    return { message: '4-digit login PIN saved successfully.', hasPin: true };
  }

  async updateProfile(userId: string, dto: { fullName?: string; phone?: string; email?: string }) {
    const data: any = {};
    if (dto.fullName && dto.fullName.trim()) data.fullName = dto.fullName.trim();
    if (dto.phone && dto.phone.trim()) data.phone = dto.phone.trim();
    if (dto.email !== undefined) data.email = dto.email.trim() || null;

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        phone: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    return { message: 'Profile updated successfully.', user: updated };
  }
}

