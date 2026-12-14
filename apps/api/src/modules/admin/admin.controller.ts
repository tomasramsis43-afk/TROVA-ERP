import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsDefined, IsISO8601, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { AnyAuthenticated, AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CACHE_NAMESPACES } from '../../common/cache/cache.constants';
import { Cacheable } from '../../common/cache/cache.decorators';
import { AdminService, SettingInput } from './admin.service';

class SettingsBody {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SettingItem)
  settings!: SettingItem[];
}

class SettingItem {
  @Matches(/^[A-Za-z0-9._-]{1,80}$/)
  key!: string;

  @IsDefined()
  value!: unknown;
}

class CreatePeriodBody {
  @IsString() @MinLength(3) @MaxLength(60)
  name!: string;

  @IsISO8601({ strict: true })
  startDate!: string;

  @IsISO8601({ strict: true })
  endDate!: string;
}

class UpdatePeriodBody {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(60)
  name?: string;
}

class ReopenPeriodBody {
  @IsString() @MinLength(10) @MaxLength(500)
  reason!: string;
}

class RoleBody {
  @Matches(/^[A-Z][A-Z0-9_]{2,39}$/)
  code!: string;

  @IsString() @MinLength(2) @MaxLength(60)
  nameAr!: string;

  @IsString() @MinLength(2) @MaxLength(60)
  nameEn!: string;

  @IsOptional() @IsArray() @ArrayMaxSize(300) @IsString({ each: true })
  permissionCodes?: string[];
}

class UpdateRoleBody {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(60)
  nameAr?: string;

  @IsOptional() @IsString() @MinLength(2) @MaxLength(60)
  nameEn?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(300) @IsString({ each: true })
  permissionCodes?: string[];
}

@ApiTags('admin')
@ApiBearerAuth()
@Controller()
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  // ---- settings --------------------------------------------------------

  @Get('company-profile')
  @AnyAuthenticated()
  @Cacheable({ namespace: CACHE_NAMESPACES.admin })
  companyProfile() {
    return this.admin.companyProfile();
  }

  @Get('settings')
  @RequirePermissions('settings:view')
  @Cacheable({ namespace: CACHE_NAMESPACES.admin })
  settings() {
    return this.admin.listSettings();
  }

  @Put('settings')
  @RequirePermissions('settings:update')
  saveSettings(@Body() body: SettingsBody, @CurrentUser() u: AuthUser) {
    return this.admin.updateSettings(body.settings as unknown as SettingInput[], u.id);
  }

  // ---- fiscal periods --------------------------------------------------

  @Get('fiscal-periods')
  @RequirePermissions('accounting:view')
  periods() {
    return this.admin.listPeriods();
  }

  @Post('fiscal-periods')
  @RequirePermissions('accounting:create')
  createPeriod(@Body() body: CreatePeriodBody, @CurrentUser() u: AuthUser) {
    return this.admin.createPeriod(body, u.id);
  }

  @Patch('fiscal-periods/:id')
  @RequirePermissions('accounting:approve')
  updatePeriod(@Param('id', ParseUUIDPipe) id: string, @Body() body: UpdatePeriodBody, @CurrentUser() u: AuthUser) {
    return this.admin.updatePeriod(id, body, u.id);
  }

  @Post('fiscal-periods/:id/close')
  @RequirePermissions('accounting:approve', 'finance:close_period')
  closePeriod(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.admin.closePeriod(id, u.id);
  }

  @Post('fiscal-periods/:id/reopen')
  @RequirePermissions('accounting:approve', 'finance:reopen_period')
  reopenPeriod(@Param('id', ParseUUIDPipe) id: string, @Body() body: ReopenPeriodBody, @CurrentUser() u: AuthUser) {
    return this.admin.reopenPeriod(id, body.reason, u.id);
  }

  // ---- roles & permissions ---------------------------------------------

  @Get('permissions')
  @RequirePermissions('roles:view')
  @Cacheable({ namespace: CACHE_NAMESPACES.admin })
  permissions() {
    return this.admin.listPermissions();
  }

  @Get('roles')
  @RequirePermissions('roles:view')
  @Cacheable({ namespace: CACHE_NAMESPACES.admin })
  roles() {
    return this.admin.listRoles();
  }

  @Post('roles')
  @RequirePermissions('roles:create')
  createRole(@Body() body: RoleBody, @CurrentUser() u: AuthUser) {
    return this.admin.createRole(body, u);
  }

  @Patch('roles/:id')
  @RequirePermissions('roles:update')
  updateRole(@Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateRoleBody, @CurrentUser() u: AuthUser) {
    return this.admin.updateRole(id, body, u);
  }
}
