import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

const CODE = /^[A-Za-z0-9_-]{1,20}$/;

export class CreateStorageZoneDto {
  @Matches(CODE)
  code!: string;

  @IsString() @MinLength(1) @MaxLength(120)
  nameAr!: string;

  @IsString() @MinLength(1) @MaxLength(120)
  nameEn!: string;

  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsUUID()
  warehouseId!: string;
}

export class UpdateStorageZoneDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120)
  nameAr?: string;

  @IsOptional() @IsString() @MinLength(1) @MaxLength(120)
  nameEn?: string;

  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

export class CreateStorageShelfDto {
  @Matches(CODE)
  code!: string;

  @IsString() @MinLength(1) @MaxLength(120)
  nameAr!: string;

  @IsString() @MinLength(1) @MaxLength(120)
  nameEn!: string;

  @IsOptional() @IsEnum([1, 2, 3, 4, 5])
  level?: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsUUID()
  zoneId!: string;
}

export class UpdateStorageShelfDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120)
  nameAr?: string;

  @IsOptional() @IsString() @MinLength(1) @MaxLength(120)
  nameEn?: string;

  @IsOptional() @IsEnum([1, 2, 3, 4, 5])
  level?: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

export class CreateStorageBinDto {
  @Matches(CODE)
  code!: string;

  @IsOptional() @IsString() @MaxLength(120)
  nameAr?: string;

  @IsOptional() @IsString() @MaxLength(120)
  nameEn?: string;

  @IsOptional() @Matches(/^\d{1,14}(\.\d{1,4})?$/)
  capacityQty?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsUUID()
  shelfId!: string;
}

export class UpdateStorageBinDto {
  @IsOptional() @IsString() @MaxLength(120)
  nameAr?: string;

  @IsOptional() @IsString() @MaxLength(120)
  nameEn?: string;

  @IsOptional() @Matches(/^\d{1,14}(\.\d{1,4})?$/)
  capacityQty?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

export class StorageQueryDto {
  @IsOptional() @IsUUID()
  warehouseId?: string;

  @IsOptional() @IsUUID()
  zoneId?: string;

  @IsOptional() @IsUUID()
  shelfId?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsOptional() @Matches(/^\d+$/)
  page?: string;

  @IsOptional() @Matches(/^\d+$/)
  pageSize?: string;

  @IsOptional() @IsString()
  q?: string;
}