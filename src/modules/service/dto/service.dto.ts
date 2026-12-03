import { IsNotEmpty, IsString, IsBoolean, IsOptional, IsNumber } from 'class-validator';

export class CreateServiceTicketDto {
  @IsString()
  @IsOptional()
  inquiryId?: string;

  @IsString()
  @IsOptional()
  customerName?: string;

  @IsString()
  @IsOptional()
  customerPhone?: string;

  @IsString()
  @IsOptional()
  city?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsNumber()
  @IsOptional()
  requestedKw?: number;

  @IsString()
  @IsNotEmpty()
  issueType: string; // 'Inverter short circuit', 'MCB burned', 'No units generated'

  @IsString()
  @IsOptional()
  description?: string;

  @IsBoolean()
  @IsOptional()
  isUrgent?: boolean;

  @IsNumber()
  @IsOptional()
  repairCost?: number;

  @IsNumber()
  @IsOptional()
  daysToResolve?: number;

  @IsString()
  @IsOptional()
  assignedTechnicianId?: string;
}

export class AssignServiceTechDto {
  @IsString()
  @IsNotEmpty()
  technicianId: string;

  @IsNumber()
  @IsOptional()
  daysToResolve?: number;
}

export class SubmitServiceReportDto {
  @IsString({ each: true })
  partsUsed: string[]; // ['Fuse', 'Cable', 'MCB', 'Inverter']

  @IsNumber()
  @IsOptional()
  daysToResolve?: number;

  @IsBoolean()
  isChargeable: boolean;

  @IsNumber()
  @IsOptional()
  repairCost?: number;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  customerRemark?: string;

  @IsString({ each: true })
  @IsOptional()
  repairPhotos?: string[];
}

