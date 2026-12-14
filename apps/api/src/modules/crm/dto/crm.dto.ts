import { CrmActivityType, CrmLeadSource, CrmLeadStage, CrmPriority, CrmTicketStatus, CrmTicketType } from '@prisma/client';
import { IsEnum, IsISO8601, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const MONEY = /^\d{1,16}(\.\d{1,2})?$/;

export class CreateTicketDto {
  @IsUUID()
  customerId!: string;

  @IsString() @MinLength(2) @MaxLength(200)
  subject!: string;

  @IsOptional() @IsString() @MaxLength(4000)
  description?: string;

  @IsEnum(CrmTicketType)
  type!: CrmTicketType;

  @IsOptional() @IsEnum(CrmPriority)
  priority?: CrmPriority;

  @IsOptional() @IsUUID()
  assignedToId?: string;
}

export class UpdateTicketDto {
  @IsOptional() @IsEnum(CrmTicketStatus)
  status?: CrmTicketStatus;

  @IsOptional() @IsEnum(CrmPriority)
  priority?: CrmPriority;

  @IsOptional() @IsUUID()
  assignedToId?: string;

  @IsOptional() @IsString() @MaxLength(4000)
  resolution?: string;

  @IsOptional() @IsInt() @Min(1) @Max(5)
  rating?: number;
}

export class CreateLeadDto {
  @IsString() @MinLength(2) @MaxLength(200)
  name!: string;

  @IsOptional() @IsString() @MaxLength(200)
  contactName?: string;

  @IsOptional() @IsString() @MaxLength(60)
  phone?: string;

  @IsOptional() @IsEnum(CrmLeadSource)
  source?: CrmLeadSource;

  @IsOptional() @Matches(MONEY)
  expectedValue?: string;

  @IsOptional() @IsString() @MaxLength(4000)
  notes?: string;

  @IsOptional() @IsUUID()
  assignedToId?: string;
}

export class UpdateLeadDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200)
  name?: string;

  @IsOptional() @IsString() @MaxLength(200)
  contactName?: string;

  @IsOptional() @IsString() @MaxLength(60)
  phone?: string;

  @IsOptional() @IsEnum(CrmLeadStage)
  stage?: CrmLeadStage;

  @IsOptional() @Matches(MONEY)
  expectedValue?: string;

  @IsOptional() @IsString() @MaxLength(4000)
  notes?: string;

  @IsOptional() @IsString() @MaxLength(500)
  lostReason?: string;

  @IsOptional() @IsUUID()
  assignedToId?: string;
}

export class ConvertLeadDto {
  @Matches(/^[A-Za-z0-9._-]{1,30}$/)
  code!: string;
}

export class CreateActivityDto {
  @IsEnum(CrmActivityType)
  type!: CrmActivityType;

  @IsString() @MinLength(2) @MaxLength(200)
  subject!: string;

  @IsOptional() @IsString() @MaxLength(4000)
  notes?: string;

  @IsOptional() @IsISO8601()
  dueAt?: string;

  @IsOptional() @IsUUID()
  customerId?: string;

  @IsOptional() @IsUUID()
  leadId?: string;

  @IsOptional() @IsUUID()
  ticketId?: string;

  @IsOptional() @IsUUID()
  assignedToId?: string;
}

export class CompleteActivityDto {
  @IsString() @MinLength(2) @MaxLength(2000)
  outcome!: string;

  @IsOptional() @IsISO8601()
  nextDueAt?: string;
}
