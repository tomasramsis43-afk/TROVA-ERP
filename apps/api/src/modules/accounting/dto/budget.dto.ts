import { IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

export class UpsertBudgetDto {
  @IsInt() @Min(2000) @Max(2200)
  year!: number;

  /** 1..12 for monthly, 0 for the annual budget. */
  @IsInt() @Min(0) @Max(12)
  month!: number;

  @IsUUID()
  accountId!: string;

  @Matches(/^\d{1,16}(\.\d{1,2})?$/)
  amount!: string;

  @IsOptional() @IsString() @MaxLength(300)
  note?: string;
}
