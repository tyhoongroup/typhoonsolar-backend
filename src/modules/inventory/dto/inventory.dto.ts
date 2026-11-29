import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateInventoryItemDto {
  @IsString()
  @IsNotEmpty()
  category: string;

  @IsString()
  @IsOptional()
  brand?: string;

  @IsString()
  @IsOptional()
  subcategory?: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  unit?: string;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  unitPrice?: number;

  @IsInt()
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  stockQty?: number;

  @IsInt()
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  minStock?: number;
}

export class UpdateInventoryItemDto {
  @IsString()
  @IsOptional()
  category?: string;

  @IsString()
  @IsOptional()
  brand?: string;

  @IsString()
  @IsOptional()
  subcategory?: string;

  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  unit?: string;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  unitPrice?: number;

  @IsInt()
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  stockQty?: number;

  @IsInt()
  @IsOptional()
  @Type(() => Number)
  stockDelta?: number;

  @IsInt()
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  minStock?: number;
}

