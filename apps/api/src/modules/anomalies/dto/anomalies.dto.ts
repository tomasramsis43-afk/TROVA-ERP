import { IsOptional, Matches } from 'class-validator';

export class AnomaliesQueryDto {
  /** First day to review (YYYY-MM-DD). Defaults to six days before `to`. */
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  /** Last day to review (YYYY-MM-DD). Defaults to today. */
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;
}
