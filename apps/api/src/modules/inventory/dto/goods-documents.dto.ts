import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

const QTY = /^(?!0+(\.0+)?$)\d{1,14}(\.\d{1,4})?$/; // strictly positive
const COST = /^\d{1,14}(\.\d{1,4})?$/;

/**
 * Standalone goods documents only cover movements that have no other owning document.
 * Purchases, sales and transfers already move stock and post to the ledger through their own
 * modules, so receipts/issues for those sources are refused instead of double counting.
 */
export const RECEIPT_SOURCES = ['OPENING', 'ADJUSTMENT'] as const;
export const ISSUE_SOURCES = ['DAMAGED', 'INTERNAL_USE', 'SAMPLE', 'ADJUSTMENT'] as const;

export class GoodsLineDto {
  @IsUUID()
  productId!: string;

  /** Entered in `unitId` (defaults to the product base unit). */
  @Matches(QTY, { message: 'quantity must be a positive number with up to 4 decimals' })
  quantity!: string;

  @IsOptional()
  @IsUUID()
  unitId?: string;

  /** Receipts only: cost per `unitId`. Required for opening stock. Ignored on issues (issues leave at average cost). */
  @IsOptional()
  @Matches(COST, { message: 'unitCost must be a non-negative number with up to 4 decimals' })
  unitCost?: string;

  /** Receipts only. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  batchNo?: string;

  /** Receipts only. */
  @IsOptional()
  @IsISO8601({ strict: true })
  expiryDate?: string;

  /** Receipt: bin the goods are placed in. Issue: bin they are taken from. */
  @IsOptional()
  @IsUUID()
  binId?: string;
}

export class CreateGoodsReceiptDto {
  @IsUUID()
  warehouseId!: string;

  @IsIn(RECEIPT_SOURCES as unknown as string[])
  source!: (typeof RECEIPT_SOURCES)[number];

  @IsISO8601({ strict: true })
  date!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  idempotencyKey?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => GoodsLineDto)
  lines!: GoodsLineDto[];
}

export class CreateGoodsIssueDto {
  @IsUUID()
  warehouseId!: string;

  @IsIn(ISSUE_SOURCES as unknown as string[])
  source!: (typeof ISSUE_SOURCES)[number];

  @IsISO8601({ strict: true })
  date!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  idempotencyKey?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => GoodsLineDto)
  lines!: GoodsLineDto[];
}

/** Replaces every line of a draft document. */
export class SetGoodsLinesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => GoodsLineDto)
  lines!: GoodsLineDto[];
}

export class CancelGoodsDocumentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}
