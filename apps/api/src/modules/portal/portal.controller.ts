import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/auth.decorators';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorators';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PortalService } from './portal.service';
import { PortalRegisterDto } from './dto/portal.dto';

@ApiTags('portal')
@ApiBearerAuth()
@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Post('register')
  @Public()
  @RateLimit('auth', 'register', 'customerCode')
  register(@Body() dto: PortalRegisterDto) {
    return this.portal.register(dto.email, dto.password, dto.customerCode, dto.phone ?? '');
  }

  @Get('me')
  @RequirePermissions('portal:view')
  me(@CurrentUser() u: AuthUser) {
    return this.portal.me(u);
  }

  @Get('statement')
  @RequirePermissions('portal:view')
  statement(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.portal.statement(u, from, to);
  }

  @Get('invoices')
  @RequirePermissions('portal:view')
  invoices(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.portal.invoices(u, from, to);
  }
}