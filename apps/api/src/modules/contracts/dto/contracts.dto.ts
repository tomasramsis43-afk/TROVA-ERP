import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max,
  MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';

const MONEY = /^\d{1,16}(\.\d{1,2})?$/;
const POSITIVE_MONEY = /^(?!0+(\.0+)?$)\d{1,16}(\.\d{1,2})?$/;
const QTY = /^(?!0+(\.0+)?$)\d{1,14}(\.\d{1,4})?$/;
const PRICE = /^\d{1,14}(\.\d{1,4})?$/;
const PERCENT = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

export enum ContractKindDto {
  DEVICE_SALE = 'DEVICE_SALE',
  MAINTENANCE = 'MAINTENANCE',
}

export enum ContractOriginDto {
  COMPANY = 'COMPANY',
  TECHNICIAN = 'TECHNICIAN',
}

export class ContractLineDto {
  @IsUUID()
  productId!: string;

  @Matches(QTY)
  quantity!: string;

  /** Omit to use the customer's price; overriding needs sales:edit_price. */
  @IsOptional() @Matches(PRICE)
  unitPrice?: string;
}

export class CreateContractDto {
  @IsString() @MinLength(8) @MaxLength(100)
  idempotencyKey!: string;

  @IsEnum(ContractKindDto)
  kind!: ContractKindDto;

  @IsUUID()
  customerId!: string;

  @IsEnum(ContractOriginDto)
  origin!: ContractOriginDto;

  @IsOptional() @IsUUID()
  originRepresentativeId?: string;

  @IsDateString()
  contractDate!: string;

  @IsInt() @Min(1) @Max(120)
  months!: number;

  /** Defaults to one month after the contract date. */
  @IsOptional() @IsDateString()
  firstDueDate?: string;

  @IsOptional() @Matches(MONEY)
  downPayment?: string;

  /** The cash box, bank or technician custody box that receives the down payment. */
  @IsOptional() @IsUUID()
  downPaymentAccountId?: string;

  /** Technician commission percent; defaults to the setting contracts.commissionPercent. */
  @IsOptional() @Matches(PERCENT)
  commissionRate?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;

  // DEVICE_SALE
  @IsOptional() @IsUUID()
  warehouseId?: string;

  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20)
  @ValidateNested({ each: true }) @Type(() => ContractLineDto)
  lines?: ContractLineDto[];

  @IsOptional() @IsBoolean()
  applyVat?: boolean;

  @IsOptional() @IsString() @MinLength(3) @MaxLength(300)
  creditOverrideReason?: string;

  /** DEVICE_SALE: also record the installed filter of this model, so its cartridge schedule starts on the contract date. */
  @IsOptional() @IsUUID()
  installFilterModelId?: string;

  // MAINTENANCE
  @IsOptional() @Matches(POSITIVE_MONEY)
  totalValue?: string;

  /** MAINTENANCE: the customer's installed filter the contract maintains. */
  @IsOptional() @IsUUID()
  customerFilterId?: string;
}

export class CollectInstallmentDto {
  @IsString() @MinLength(8) @MaxLength(100)
  idempotencyKey!: string;

  @IsDateString()
  date!: string;

  @Matches(POSITIVE_MONEY)
  amount!: string;

  /** Office cash box or bank, or the technician's custody box when representativeId is set. */
  @IsUUID()
  financialAccountId!: string;

  @IsOptional() @IsUUID()
  representativeId?: string;

  @IsOptional() @IsString() @MaxLength(300)
  note?: string;
}

export class AdjustInstallmentDto {
  /** New amount; the difference is spread over the later unpaid installments. */
  @IsOptional() @Matches(POSITIVE_MONEY)
  amount?: string;

  @IsOptional() @IsDateString()
  dueDate?: string;

  @IsString() @MinLength(3) @MaxLength(300)
  reason!: string;
}

/** Flags an active contract as defaulted (the customer stopped paying), or puts it back to active. */
export class ContractDefaultDto {
  @IsBoolean()
  defaulted!: boolean;

  @IsString() @MinLength(3) @MaxLength(300)
  reason!: string;
}

export class RespreadDto {
  @IsInt() @Min(1) @Max(120)
  months!: number;

  @IsOptional() @IsDateString()
  firstDueDate?: string;

  @IsString() @MinLength(3) @MaxLength(300)
  reason!: string;
}

export class CompleteVisitDto {
  @IsDateString()
  doneAt!: string;

  @IsOptional() @IsUUID()
  representativeId?: string;

  /**
   * Where the cartridges come from when the office confirms a visit without a technician's van. A technician's
   * visit always takes them from their own van. Without either, no stock moves (the cartridges were issued apart).
   */
  @IsOptional() @IsUUID()
  warehouseId?: string;

  /** Office only: the cartridges were already issued another way, so nothing leaves stock now. */
  @IsOptional() @IsBoolean()
  skipStock?: boolean;

  @IsOptional() @IsString() @MaxLength(300)
  note?: string;
}

export class ContractListQueryDto {
  @IsOptional() @IsIn(['ACTIVE', 'COMPLETED', 'CANCELLED', 'DEFAULTED'])
  status?: string;

  @IsOptional() @IsIn(['DEVICE_SALE', 'MAINTENANCE'])
  kind?: string;

  @IsOptional() @IsUUID()
  customerId?: string;

  @IsOptional() @IsUUID()
  representativeId?: string;

  @IsOptional() @IsString()
  page?: string;

  @IsOptional() @IsString()
  pageSize?: string;
}

export class DueQueryDto {
  @IsOptional() @IsDateString()
  until?: string;
}

export class TerminationOptionsDto {
  @IsOptional() @IsDateString()
  terminationDate?: string;

  @IsOptional() @IsIn(['FULL', 'PARTIAL', 'NONE'])
  refundPolicy?: 'FULL' | 'PARTIAL' | 'NONE';

  /** PARTIAL only: the amount kept from what was paid; omit for the suggested deduction. */
  @IsOptional() @Matches(MONEY)
  deduction?: string;

  @IsOptional() @IsBoolean()
  deviceReturned?: boolean;

  @IsOptional() @IsIn(['CANCEL', 'KEEP_AS_DEBT', 'WRITE_OFF'])
  unpaidPolicy?: 'CANCEL' | 'KEEP_AS_DEBT' | 'WRITE_OFF';

  @IsOptional() @IsIn(['REVERSE_FULL', 'REVERSE_PROPORTIONAL', 'KEEP'])
  commissionPolicy?: 'REVERSE_FULL' | 'REVERSE_PROPORTIONAL' | 'KEEP';
}

export class TerminateContractDto extends TerminationOptionsDto {
  /** Where the refund is paid from (required when something is refunded). */
  @IsOptional() @IsUUID()
  refundAccountId?: string;

  /** Where a returned device goes; defaults to the warehouse it was sold from. */
  @IsOptional() @IsUUID()
  returnWarehouseId?: string;

  @IsString() @MinLength(3) @MaxLength(300)
  reason!: string;
}
