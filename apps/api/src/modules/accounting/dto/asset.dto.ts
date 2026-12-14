import { IsEnum, IsISO8601, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';

const MONEY = /^\d{1,16}(\.\d{1,2})?$/;

export class CreateFixedAssetDto {
  @Matches(/^[A-Za-z0-9_-]{1,30}$/)
  code!: string;

  @IsString() @MinLength(1) @MaxLength(160)
  nameAr!: string;

  @IsOptional() @IsString() @MaxLength(160)
  nameEn?: string;

  @IsOptional() @IsString() @MaxLength(80)
  category?: string;

  @IsISO8601({ strict: true })
  purchaseDate!: string;

  @Matches(MONEY)
  cost!: string;

  @IsOptional() @Matches(MONEY)
  salvageValue?: string;

  @IsInt() @Min(1)
  usefulLifeMonths!: number;

  @IsOptional() @IsUUID()
  assetAccountId?: string;

  @IsOptional() @IsUUID()
  depreciationExpenseAccountId?: string;

  @IsOptional() @IsUUID()
  accumulatedDepreciationAccountId?: string;

  /** Cashbox/bank used to pay for the asset; when supplied an acquisition journal is posted. */
  @IsOptional() @IsUUID()
  financialAccountId?: string;

  @IsString() @MinLength(8) @MaxLength(100)
  idempotencyKey!: string;
}

export class DepreciateAssetDto {
  /** "YYYY-MM" */
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period!: string;
}

export enum AssetDisposalTypeDto {
  SALE = 'SALE',
  SCRAP = 'SCRAP',
}

export class DisposeAssetDto {
  @IsString() @MinLength(8) @MaxLength(100)
  idempotencyKey!: string;

  @IsISO8601({ strict: true })
  disposalDate!: string;

  @IsEnum(AssetDisposalTypeDto)
  disposalType!: AssetDisposalTypeDto;

  /** Sale proceeds; must be zero for SCRAP. */
  @Matches(MONEY)
  proceeds!: string;

  /** Cashbox/bank receiving sale proceeds; required for SALE and forbidden for SCRAP. */
  @IsOptional() @IsUUID()
  financialAccountId?: string;

  /** Revenue account used only when disposal proceeds exceed carrying amount. */
  @IsOptional() @IsUUID()
  gainAccountId?: string;

  /** Expense account used when carrying amount exceeds proceeds, including scrapping. */
  @IsOptional() @IsUUID()
  lossAccountId?: string;
}
