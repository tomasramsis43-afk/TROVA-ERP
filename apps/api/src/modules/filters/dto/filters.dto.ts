import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min,
  MinLength, ValidateNested,
} from 'class-validator';

export class FilterStageDto {
  @IsString() @MinLength(1) @MaxLength(80)
  nameAr!: string;

  @IsOptional() @IsString() @MaxLength(80)
  nameEn?: string;

  /** How many months the cartridge of this stage lasts. */
  @IsInt() @Min(1) @Max(120)
  intervalMonths!: number;

  @IsOptional() @IsUUID()
  productId?: string;
}

export class SaveFilterModelDto {
  @IsString() @MinLength(1) @MaxLength(80)
  nameAr!: string;

  @IsOptional() @IsString() @MaxLength(80)
  nameEn?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  /** The stages in order; the position in the array is the stage number. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12)
  @ValidateNested({ each: true }) @Type(() => FilterStageDto)
  stages!: FilterStageDto[];
}

export class CreateCustomerFilterDto {
  @IsUUID()
  customerId!: string;

  @IsUUID()
  filterModelId!: string;

  @IsDateString()
  installedAt!: string;

  @IsOptional() @IsString() @MaxLength(60)
  serialNo?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

export class UpdateCustomerFilterDto {
  @IsOptional() @IsString() @MaxLength(60)
  serialNo?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;

  /** Marks the filter as removed from the customer; its history is kept. */
  @IsOptional() @IsBoolean()
  removed?: boolean;
}

export class RecordStageChangeDto {
  @IsDateString()
  changedAt!: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ArrayUnique()
  @IsInt({ each: true }) @Min(1, { each: true })
  stageNos!: number[];

  @IsOptional() @IsUUID()
  representativeId?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

export class DueChangesQueryDto {
  /** List stages due on or before this day; defaults to 14 days from today. */
  @IsOptional() @IsDateString()
  until?: string;
}
