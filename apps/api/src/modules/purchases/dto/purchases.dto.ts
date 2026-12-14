import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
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
import { PaymentKindDto } from '../../sales/dto/sales.dto';

const QTY = /^(?!0+(\.0+)?$)\d{1,14}(\.\d{1,4})?$/;
const PRICE = /^\d{1,14}(\.\d{1,4})?$/;
const MONEY = /^\d{1,16}(\.\d{1,2})?$/;

export class PurchaseLineDto {
  @IsUUID()
  productId!: string;

  @Matches(QTY, { message: 'quantity must be a positive number with up to 4 decimals' })
  quantity!: string;

  @IsOptional() @IsUUID()
  unitId?: string;

  /** Optional per-line warehouse override; defaults to invoice warehouseId. */
  @IsOptional() @IsUUID()
  warehouseId?: string;

  /** Per entered unit. */
  @Matches(PRICE)
  unitPrice!: string;

  /** Batch/lot number recorded on the inbound stock layer. */
  @IsOptional() @IsString() @MaxLength(60)
  batchNo?: string;

  /** Expiry date (YYYY-MM-DD) recorded on the inbound stock layer. */
  @IsOptional() @IsISO8601({ strict: true })
  expiryDate?: string;
}

export class CreatePurchaseInvoiceDto {
  @IsString() @MinLength(8) @MaxLength(100)
  idempotencyKey!: string;

  @IsISO8601({ strict: true })
  invoiceDate!: string;

  @IsUUID()
  supplierId!: string;

  @IsUUID()
  warehouseId!: string;

  /** Cashbox or bank account for CASH purchases/returns. */
  @IsOptional() @IsUUID()
  financialAccountId?: string;

  /** Explicit per-invoice VAT toggle; when omitted, falls back to system vat.enabled. */
  @IsOptional() @IsBoolean()
  applyVat?: boolean;

  @IsEnum(PaymentKindDto)
  paymentKind!: PaymentKindDto;

  /** Freight/handling paid to a carrier (in cash); added to the landed cost of the goods. */
  @IsOptional() @Matches(MONEY)
  shippingCost?: string;

  @IsOptional() @IsString() @MaxLength(100)
  supplierRef?: string;

  /** ISO currency code of the invoice (default EGP). Line prices are in this currency. */
  @IsOptional() @IsString() @MaxLength(3)
  currency?: string;

  /** Exchange rate from `currency` to EGP. Defaults to 1. */
  @IsOptional() @Matches(MONEY)
  exchangeRate?: string;

  /** Receive goods against this purchase order (purchase invoices only). */
  @IsOptional() @IsUUID()
  purchaseOrderId?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(300)
  @ValidateNested({ each: true }) @Type(() => PurchaseLineDto)
  lines!: PurchaseLineDto[];
}

export class CreatePurchaseOrderDto {
  @IsISO8601({ strict: true })
  orderDate!: string;

  @IsOptional() @IsISO8601({ strict: true })
  expectedDate?: string;

  @IsUUID()
  supplierId!: string;

  @IsUUID()
  warehouseId!: string;

  /** Cashbox or bank account for CASH purchases/returns. */
  @IsOptional() @IsUUID()
  financialAccountId?: string;

  /** Explicit per-invoice VAT toggle; when omitted, falls back to system vat.enabled. */
  @IsOptional() @IsBoolean()
  applyVat?: boolean;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(300)
  @ValidateNested({ each: true }) @Type(() => PurchaseLineDto)
  lines!: PurchaseLineDto[];
}
