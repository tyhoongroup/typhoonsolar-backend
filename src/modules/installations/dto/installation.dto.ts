import { IsNotEmpty, IsBoolean, IsOptional, IsString, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class ArriveJobDto {
  @IsString()
  @IsNotEmpty()
  type: 'fabrication' | 'wiring';
}

export class UpdateJobProofDto {
  @IsString()
  @IsOptional()
  inquiryId?: string;

  @IsString()
  @IsOptional()
  type?: 'fabrication' | 'wiring';

  @IsBoolean()
  @IsOptional()
  structureDone?: boolean;

  @IsInt()
  @IsOptional()
  @Type(() => Number)
  @Min(1)
  noOfBlocks?: number;

  @IsString({ each: true })
  @IsOptional()
  structurePhotos?: string[];

  @IsBoolean()
  @IsOptional()
  panelsMounted?: boolean;

  @IsBoolean()
  @IsOptional()
  wiringDone?: boolean;

  @IsBoolean()
  @IsOptional()
  earthingSystemCheck?: boolean;

  @IsString({ each: true })
  @IsOptional()
  wiringPhotos?: string[];

  @IsString({ each: true })
  @IsOptional()
  earthingPhotos?: string[];

  @IsString({ each: true })
  @IsOptional()
  inverterPhotos?: string[];

  @IsString()
  @IsOptional()
  installedInverterSerial?: string;

  @IsString({ each: true })
  @IsOptional()
  installedPanelSerials?: string[];
}

