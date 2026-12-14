import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { WhatsAppService } from './whatsapp.service';

@ApiTags('whatsapp')
@ApiBearerAuth()
@RequirePermissions('settings:view')
@Controller('whatsapp')
export class WhatsAppController {
  constructor(private readonly wa: WhatsAppService) {}

  @Get('config')
  config() {
    return { configured: this.wa.configured() };
  }

  @Post('send-invoice/:id')
  @RequirePermissions('sales:view')
  sendInvoice(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.wa.sendInvoice(id);
  }
}