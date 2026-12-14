import { Body, Controller, Delete, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { isSystemAdmin } from '../../common/access-control';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { OrganizationsService } from './organizations.service';

/**
 * Organizations are platform-level records that the tenant filter does not scope, so every
 * operation is limited to system administrators; a tenant's own managers must never see,
 * rename or delete other tenants.
 */
function requireSystemAdmin(user: AuthUser): void {
  if (!isSystemAdmin(user)) throw new ForbiddenException('Only a system administrator can manage organizations');
}

@ApiTags('organizations')
@ApiBearerAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly svc: OrganizationsService) {}

  @Get() @RequirePermissions('settings:view') list(@CurrentUser() u: AuthUser) { requireSystemAdmin(u); return this.svc.list(); }
  @Get(':id') @RequirePermissions('settings:view') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { requireSystemAdmin(u); return this.svc.get(id); }
  @Post() @RequirePermissions('settings:update') create(@CurrentUser() u: AuthUser, @Body() body: unknown) { requireSystemAdmin(u); return this.svc.create(body); }
  @Patch(':id') @RequirePermissions('settings:update') update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { requireSystemAdmin(u); return this.svc.update(id, body); }
  @Delete(':id') @RequirePermissions('settings:update') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { requireSystemAdmin(u); return this.svc.remove(id); }
}
