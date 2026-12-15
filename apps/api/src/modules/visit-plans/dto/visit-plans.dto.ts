import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength, ValidateNested,
} from 'class-validator';

export enum VisitPurposeDto {
  MAINTENANCE = 'MAINTENANCE',
  INSTALLATION = 'INSTALLATION',
  COLLECTION = 'COLLECTION',
  SALE = 'SALE',
  COMPLAINT = 'COMPLAINT',
  FOLLOW_UP = 'FOLLOW_UP',
}

export enum VisitPlanStatusDto {
  DRAFT = 'DRAFT',
  SENT = 'SENT',
  CANCELLED = 'CANCELLED',
}

export class VisitPlanItemDto {
  @IsUUID()
  customerId!: string;

  @IsOptional() @IsEnum(VisitPurposeDto)
  purpose?: VisitPurposeDto;

  /** Free text such as "10:00-12:00" or "بعد العصر". */
  @IsOptional() @IsString() @MaxLength(40)
  timeWindow?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

export class SaveVisitPlanItemsDto {
  @IsOptional() @IsString() @MaxLength(1000)
  notes?: string;

  /** The stops in visiting order; the position in the array is the sequence. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200)
  @ValidateNested({ each: true }) @Type(() => VisitPlanItemDto)
  items!: VisitPlanItemDto[];
}

export class CreateVisitPlanDto extends SaveVisitPlanItemsDto {
  @IsDateString()
  planDate!: string;

  @IsUUID()
  representativeId!: string;
}

export class VisitPlanQueryDto {
  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsUUID()
  representativeId?: string;

  @IsOptional() @IsEnum(VisitPlanStatusDto)
  status?: VisitPlanStatusDto;
}

export class CustomerVisitReportQueryDto {
  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  /** Export only: xlsx (default) or pdf. */
  @IsOptional() @IsEnum(['xlsx', 'pdf'])
  format?: 'xlsx' | 'pdf';

  /** Export only: ar (default) or en. */
  @IsOptional() @IsEnum(['ar', 'en'])
  lang?: 'ar' | 'en';
}
