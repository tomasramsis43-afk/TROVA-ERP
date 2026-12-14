import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class PortalRegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @MinLength(1)
  customerCode!: string;

  @IsOptional()
  @IsString()
  phone?: string;
}
