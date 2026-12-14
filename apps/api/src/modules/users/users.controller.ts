import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CreateUserDto, ReasonDto, UpdateUserDto, UpdateUserRolesDto, UpdateUserStatusDto } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('users:view')
  list(
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '25',
    @Query('includeDeleted') includeDeleted = 'false',
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.list(
      Math.max(1, Number(page) || 1),
      Math.min(100, Math.max(1, Number(pageSize) || 25)),
      actor,
      includeDeleted === 'true',
    );
  }

  @Get(':id')
  @RequirePermissions('users:view')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.users.get(id, actor);
  }

  /** Omitting `password` creates an invite and returns a one-time `inviteToken` instead. */
  @Post()
  @RequirePermissions('users:create')
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.create(dto, actor);
  }

  /** Edit profile fields. Send `expectedUpdatedAt` to reject stale edits with 409. */
  @Patch(':id')
  @RequirePermissions('users:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.update(id, dto, actor);
  }

  /** Replaces the whole role set and signs the user out so stale permissions cannot linger. */
  @Patch(':id/roles')
  @RequirePermissions('users:update')
  updateRoles(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserRolesDto, @CurrentUser() actor: AuthUser) {
    return this.users.updateRoles(id, dto, actor);
  }

  /**
   * Returns the reset token ONCE for out-of-band delivery. It is never stored in plain text.
   * Anonymous `POST /auth/forgot-password` deliberately remains silent; this route is authenticated.
   */
  @Post(':id/reset-password')
  @RequirePermissions('users:update')
  resetPassword(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() actor: AuthUser) {
    return this.users.createResetLink(id, dto.reason, actor);
  }

  @Get(':id/sessions')
  @RequirePermissions('users:view')
  sessions(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.users.sessions(id, actor);
  }

  @Delete(':id/sessions')
  @RequirePermissions('users:update')
  revokeSessions(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() actor: AuthUser) {
    return this.users.revokeSessions(id, dto.reason, actor);
  }

  @Patch(':id/status')
  @RequirePermissions('users:update')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.setActive(id, dto.isActive, dto.reason, actor);
  }

  /** Soft delete: keeps every accounting/audit reference intact. */
  @Delete(':id')
  @RequirePermissions('users:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() actor: AuthUser) {
    return this.users.softDelete(id, dto.reason, actor);
  }

  @Post(':id/restore')
  @RequirePermissions('users:delete')
  restore(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() actor: AuthUser) {
    return this.users.restore(id, dto.reason, actor);
  }
}
