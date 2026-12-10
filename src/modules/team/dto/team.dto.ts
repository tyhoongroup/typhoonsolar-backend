import {
  IsNotEmpty,
  IsString,
  IsUUID,
  IsEnum,
  IsDateString,
  IsOptional,
  IsBoolean,
  MinLength,
  Matches,
} from 'class-validator';
import { FollowupStatus, UserRole } from '@prisma/client';

export class LogTeamFollowupDto {
  @IsUUID()
  @IsNotEmpty()
  teamMemberId: string;

  @IsString()
  @IsNotEmpty()
  taskDescription: string;

  @IsEnum(FollowupStatus)
  @IsNotEmpty()
  status: FollowupStatus; // 'ON_TRACK', 'DELAYED', 'DONE'

  @IsString()
  @IsNotEmpty()
  whatTheySaid: string; // "Waiting for customer Aadhaar copy"

  @IsDateString()
  @IsNotEmpty()
  newCommittedDate: string;
}

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsString()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsEnum(UserRole)
  @IsNotEmpty()
  role: UserRole;

  @IsString()
  @MinLength(6)
  @IsNotEmpty()
  password: string;

  @IsString()
  @Matches(/^\d{4}$/, { message: 'PIN must be exactly 4 digits' })
  @IsOptional()
  pin?: string;
}

export class UpdateUserDto {
  @IsString()
  @IsOptional()
  fullName?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsEnum(UserRole)
  @IsOptional()
  role?: UserRole;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsString()
  @IsOptional()
  password?: string;

  @IsString()
  @Matches(/^\d{4}$/, { message: 'PIN must be exactly 4 digits' })
  @IsOptional()
  pin?: string;
}

