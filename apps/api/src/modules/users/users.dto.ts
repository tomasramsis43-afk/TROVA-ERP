import { IsArray, IsBoolean, IsEmail, IsISO8601, IsIn, IsOptional, IsString, IsUUID, Matches, MinLength } from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  fullName!: string;

  /** Omit it to create an invite: the user sets a password through a one-time link instead. */
  @IsOptional()
  @IsString()
  @MinLength(10)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, { message: 'password must contain at least one letter and one digit' })
  password?: string;

  @IsArray()
  @IsString({ each: true })
  roleCodes!: string[];

  /** Defaults to the creator's branch. Leave unset for a system-wide creator. */
  @IsOptional() @IsUUID()
  branchId?: string;

  /** For portal users: CUSTOMER or SUPPLIER. */
  @IsOptional() @IsString()
  partyType?: string;

  /** For portal users: the customer/supplier id. */
  @IsOptional() @IsUUID()
  partyId?: string;
}

export class UpdateUserStatusDto {
  @IsBoolean()
  isActive!: boolean;

  @IsString()
  @MinLength(3)
  reason!: string;
}

export class ReasonDto {
  /** Every destructive or security-sensitive user change must say why. */
  @IsString()
  @MinLength(3)
  reason!: string;
}

/** All fields are optional: only supplied fields are changed. */
export class UpdateUserDto {
  @IsOptional() @IsString() @MinLength(2)
  fullName?: string;

  @IsOptional() @IsEmail()
  email?: string;

  @IsOptional() @IsString() @IsIn(['ar', 'en'])
  locale?: string;

  /** Null means "all branches" (system-wide user). */
  @IsOptional() @IsUUID()
  branchId?: string | null;

  @IsOptional() @IsString() @IsIn(['CUSTOMER', 'SUPPLIER'])
  partyType?: string | null;

  @IsOptional() @IsUUID()
  partyId?: string | null;

  /** Optimistic locking: the client sends the updatedAt it read. */
  @IsOptional() @IsISO8601()
  expectedUpdatedAt?: string;
}

export class UpdateUserRolesDto extends ReasonDto {
  @IsArray()
  @IsString({ each: true })
  roleCodes!: string[];
}
