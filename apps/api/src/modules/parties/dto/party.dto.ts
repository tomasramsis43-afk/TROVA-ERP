import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const MONEY = /^\d{1,16}(\.\d{1,2})?$/;

class PartyBase {
  @IsOptional() @IsString() @MaxLength(60)
  phone?: string;

  @IsOptional() @IsString() @MaxLength(300)
  address?: string;

  @IsOptional() @IsInt() @Min(0) @Max(365)
  paymentTermsDays?: number;
}

export class CreateCustomerDto extends PartyBase {
  @Matches(/^[A-Za-z0-9._-]{1,30}$/)
  code!: string;

  @IsString() @MinLength(1) @MaxLength(200)
  nameAr!: string;

  @IsOptional() @IsString() @MaxLength(200)
  nameEn?: string;

  @IsOptional() @Matches(MONEY)
  creditLimit?: string;

  @IsOptional() @IsUUID()
  regionId?: string;

  @IsOptional() @IsUUID()
  routeId?: string;

  @IsOptional() @IsUUID()
  representativeId?: string;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 7 }) @Min(-90) @Max(90)
  latitude?: number | null;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 7 }) @Min(-180) @Max(180)
  longitude?: number | null;
}

export class UpdateCustomerDto extends PartyBase {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
  nameAr?: string;

  @IsOptional() @IsString() @MaxLength(200)
  nameEn?: string;

  @IsOptional() @Matches(MONEY)
  creditLimit?: string;

  @IsOptional() @IsUUID()
  regionId?: string;

  @IsOptional() @IsUUID()
  routeId?: string;

  @IsOptional() @IsUUID()
  representativeId?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 7 }) @Min(-90) @Max(90)
  latitude?: number | null;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 7 }) @Min(-180) @Max(180)
  longitude?: number | null;
}

export class CreateSupplierDto extends PartyBase {
  @Matches(/^[A-Za-z0-9._-]{1,30}$/)
  code!: string;

  @IsString() @MinLength(1) @MaxLength(200)
  nameAr!: string;

  @IsOptional() @IsString() @MaxLength(200)
  nameEn?: string;
}

export class UpdateSupplierDto extends PartyBase {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
  nameAr?: string;

  @IsOptional() @IsString() @MaxLength(200)
  nameEn?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}


/** `?amount=150.00` previews how a new payment would be spread over the open charges. */
export class OpenChargesQueryDto {
  @IsOptional() @Matches(/^\d{1,16}(\.\d{1,2})?$/, { message: 'amount must be a non-negative number with up to 2 decimals' })
  amount?: string;
}
