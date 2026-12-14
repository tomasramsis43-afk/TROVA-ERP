import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { EtaService } from './eta.service';

@ApiTags('eta')
@ApiBearerAuth()
@RequirePermissions('settings:view')
@Controller('eta')
export class EtaController {
  constructor(private readonly eta: EtaService) {}

  /** Whether ETA integration is configured on this deployment. */
  @Get('config')
  config() {
    return { configured: this.eta.configured() };
  }

  /** Submits a posted sales invoice to the Egyptian Tax Authority. */
  @Post('invoices/:id/submit')
  @RequirePermissions('sales:update')
  submit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.eta.submitInvoice(id);
  }

  /** Refreshes the ETA status of a previously submitted invoice. */
  @Post('invoices/:id/refresh')
  @RequirePermissions('sales:view')
  refresh(@Param('id', ParseUUIDPipe) id: string) {
    return this.eta.refreshStatus(id);
  }
}