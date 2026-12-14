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

const QTY = /^(?!0+(\.0+)?$)\d{1,14}(\.\d{1,4})?$/;
const PRICE = /^\d{1,14}(\.\d{1,4})?$/;
const MONEY = /^\d{1,16}(\.\d{1,2})?$/;

export enum PaymentKindDto {
  CASH = 'CASH',
  CREDIT = 'CREDIT',
}

export enum PriceListDto {
  RETAIL = 'RETAIL',
  WHOLESALE = 'WHOLESALE',
}

export enum ReturnConditionDto {
  GOOD = 'GOOD',
  DAMAGED = 'DAMAGED',
}

export class SalesLineDto {
  @IsUUID()
  productId!: string;

  @Matches(QTY, { message: 'quantity must be a positive number with up to 4 decimals' })
  quantity!: string;

  @IsOptional() @IsUUID()
  unitId?: string;

  /** Optional per-line warehouse override; defaults to invoice warehouseId. */
  @IsOptional() @IsUUID()
  warehouseId?: string;

  /** Per entered unit. Omit to use the customer price / price list. Overriding needs sales:edit_price. */
  @IsOptional() @Matches(PRICE)
  unitPrice?: string;

  /** Absolute discount for the line. Needs sales:discount. */
  @IsOptional() @Matches(MONEY)
  discount?: string;
}

export class CreateSalesInvoiceDto {
  /** Client-generated UUID. The same value never creates a second invoice (offline replay safe). */
  @IsString() @MinLength(8) @MaxLength(100)
  idempotencyKey!: string;

  @IsISO8601({ strict: true })
  invoiceDate!: string;

  @IsEnum(PaymentKindDto)
  paymentKind!: PaymentKindDto;

  @IsOptional() @IsUUID()
  customerId?: string;

  @IsUUID()
  warehouseId!: string;

  /** Cashbox or bank account for CASH documents (ignored when a representative's custody applies). */
  @IsOptional() @IsUUID()
  financialAccountId?: string;

  /**
   * CREDIT sales only: the part collected now (goes to the cashbox / rep custody); the rest stays on the customer's account.
   * Ignored for CASH (always paid in full) and for returns.
   */
  @IsOptional() @Matches(MONEY)
  paidAmount?: string;

  /** Explicit per-invoice VAT toggle; when omitted, falls back to system vat.enabled. */
  @IsOptional() @IsBoolean()
  applyVat?: boolean;

  @IsOptional() @IsEnum(PriceListDto)
  priceList?: PriceListDto;

  @IsOptional() @IsUUID()
  representativeId?: string;

  /** Fulfil (part of) this sales order (sale invoices only). */
  @IsOptional() @IsUUID()
  salesOrderId?: string;
  /** ISO currency code of the invoice (default EGP). Line prices are in this currency. */
  @IsOptional() @IsString() @MaxLength(3)
  currency?: string;

  /** Exchange rate from currency to EGP. Defaults to 1. */
  @IsOptional() @Matches(MONEY)
  exchangeRate?: string;


  @IsOptional() @IsString() @MaxLength(500)
  note?: string;

  /** Required to sell on credit beyond the customer's limit; only users with sales:override_credit_limit may use it. */
  @IsOptional() @IsString() @MinLength(3) @MaxLength(300)
  creditOverrideReason?: string;

  /** Required when an authorised user sells more stock than is on hand. */
  @IsOptional() @IsString() @MinLength(3) @MaxLength(300)
  negativeStockReason?: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(300)
  @ValidateNested({ each: true }) @Type(() => SalesLineDto)
  lines!: SalesLineDto[];
}

export class CreateSalesReturnDto extends CreateSalesInvoiceDto {
  @IsOptional() @IsUUID()
  originalInvoiceId?: string;

  @IsOptional() @IsEnum(ReturnConditionDto)
  condition?: ReturnConditionDto;
}

export class CancelDocumentDto {
  @IsString() @MinLength(3) @MaxLength(300)
  reason!: string;
}

export enum SalesOrderKindDto {
  QUOTATION = 'QUOTATION',
  ORDER = 'ORDER',
}

export class CreateSalesOrderDto {
  @IsEnum(SalesOrderKindDto)
  kind!: SalesOrderKindDto;

  @IsISO8601({ strict: true })
  docDate!: string;

  @IsOptional() @IsISO8601({ strict: true })
  validUntil?: string;

  @IsUUID()
  customerId!: string;

  @IsUUID()
  warehouseId!: string;

  /** Cashbox or bank account for CASH documents (ignored when a representative's custody applies). */
  @IsOptional() @IsUUID()
  financialAccountId?: string;

  /** Explicit per-invoice VAT toggle; when omitted, falls back to system vat.enabled. */
  @IsOptional() @IsBoolean()
  applyVat?: boolean;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(300)
  @ValidateNested({ each: true }) @Type(() => SalesLineDto)
  lines!: SalesLineDto[];
}
