import { IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class RecordPaymentDto {
  @IsString()
  @IsOptional()
  milestoneId?: string;

  @IsString()
  @IsOptional()
  inquiryId?: string;

  @IsString()
  @IsOptional()
  title?: string;

  @IsNumber()
  @IsNotEmpty()
  amount: number;

  @IsString()
  @IsOptional()
  paymentMode?: string;

  @IsString()
  @IsOptional()
  transactionRef?: string;

  @IsString()
  @IsOptional()
  proofFilePath?: string;
}
