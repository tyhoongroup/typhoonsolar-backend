import { IsNotEmpty, IsString, IsOptional, IsDateString } from 'class-validator';

export class SubmitSrNumberDto {
  @IsString()
  @IsNotEmpty()
  inquiryId: string;

  @IsString()
  @IsNotEmpty()
  srNumber: string;

  @IsString()
  @IsOptional()
  srReceiptPath?: string;
}

export class UpdateMeterDatesDto {
  @IsString()
  @IsNotEmpty()
  inquiryId: string;

  @IsDateString()
  @IsOptional()
  meterFileSubmitDate?: string;

  @IsDateString()
  @IsOptional()
  gebMeterInstallDate?: string;

  @IsDateString()
  @IsOptional()
  meterStartDate?: string;
}

export class UpdateSubsidyDto {
  @IsString()
  @IsNotEmpty()
  inquiryId: string;

  @IsString()
  @IsNotEmpty()
  subsidyStatus: 'PENDING' | 'CLAIMED' | 'DISBURSED' | 'QUERY' | 'RECEIVED';

  @IsString()
  @IsOptional()
  subsidyQueryNo?: string;

  @IsString()
  @IsOptional()
  subsidyQueryDesc?: string;

  @IsDateString()
  @IsOptional()
  subsidyClaimedDate?: string;

  @IsDateString()
  @IsOptional()
  subsidyDisbursedDate?: string;

  @IsDateString()
  @IsOptional()
  subsidyReceivedDate?: string;
}

