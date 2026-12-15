import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsISO8601,
  IsObject,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export enum SyncOpType {
  SALE = 'SALE',
  RETURN = 'RETURN',
  COLLECTION = 'COLLECTION',
  EXPENSE = 'EXPENSE',
  VISIT = 'VISIT',
  CUSTOMER = 'CUSTOMER',
  STOCKTAKE = 'STOCKTAKE',
  /** A payment on an installment contract, collected into the technician's custody. */
  CONTRACT_COLLECTION = 'CONTRACT_COLLECTION',
  /** A maintenance visit of a contract, done by the technician. */
  CONTRACT_VISIT = 'CONTRACT_VISIT',
  /** Cartridges changed on a customer's filter (no money involved). */
  FILTER_CHANGE = 'FILTER_CHANGE',
  /** The customer's place on the map, recorded by the representative standing at the door. */
  CUSTOMER_LOCATION = 'CUSTOMER_LOCATION',
  /** A new installment contract signed at the customer (device sale from the van, or maintenance of an installed filter). */
  CONTRACT_SIGN = 'CONTRACT_SIGN',
  /** A filter installed at a customer, so its cartridge schedule starts. */
  FILTER_INSTALL = 'FILTER_INSTALL',
  /** A filter taken away from a customer, so its cartridges stop falling due. */
  FILTER_REMOVE = 'FILTER_REMOVE',
}

export class SyncOperationDto {
  /** Client-generated UUID, stable across retries. */
  @IsUUID()
  opId!: string;

  @IsEnum(SyncOpType)
  type!: SyncOpType;

  @IsISO8601()
  clientCreatedAt!: string;

  @IsObject()
  payload!: Record<string, unknown>;
}

export class PushDto {
  @IsString() @MinLength(3) @MaxLength(100)
  deviceId!: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200)
  @ValidateNested({ each: true }) @Type(() => SyncOperationDto)
  operations!: SyncOperationDto[];
}
