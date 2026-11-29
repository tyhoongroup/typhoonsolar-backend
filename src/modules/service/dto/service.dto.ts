import { IsNotEmpty, IsString, IsBoolean, IsOptional, IsNumber, IsUUID } from 'class-validator';

export class CreateServiceTicketDto {
  @IsUUID()
  @IsNotEmpty()
  inquiryId: string;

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

