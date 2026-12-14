import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public, RequirePermissions } from '../../common/decorators/auth.decorators';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorators';
import { tenantStorage } from '../../database/tenant-context';
import { EcommerceService } from './ecommerce.service';
import { verifyWebhookSignature, webhookSignatureHeader } from './webhook-signature';

@ApiTags('ecommerce')
@ApiBearerAuth()
@RequirePermissions('ecommerce:view')
@Controller('ecommerce')
export class EcommerceController {
  constructor(private readonly svc: EcommerceService) {}

  @Get('connections')
  listConnections() { return this.svc.listConnections(); }

  @Post('connections')
  @RequirePermissions('ecommerce:create')
  createConnection(@Body() body: any) { return this.svc.createConnection(body); }

  @Patch('connections/:id')
  @RequirePermissions('ecommerce:update')
  updateConnection(@Param('id', ParseUUIDPipe) id: string, @Body() body: any) { return this.svc.updateConnection(id, body); }

  @Post('connections/:id/delete')
  @RequirePermissions('ecommerce:delete')
  deleteConnection(@Param('id', ParseUUIDPipe) id: string) { return this.svc.deleteConnection(id); }

  @Get('orders')
  listOrders(@Query('status') status?: string) { return this.svc.listOrders(status); }

  /**
   * Public webhook receiver. Authenticity is proven with the connection's HMAC
   * secret over the raw body; the connection id alone is never trusted.
   */
  @Post('webhooks/:platform')
  @Public()
  @RateLimit('webhook', 'webhook')
  async webhook(
    @Param('platform') platform: string,
    @Query('connectionId') connectionId: string,
    @Body() body: any,
    @Req() req: Request & { rawBody?: Buffer },
  ) {
    if (!connectionId) throw new BadRequestException('connectionId required');
    if (!req.rawBody) throw new BadRequestException('Raw webhook body unavailable');

    // The caller is unauthenticated, so resolve the connection across tenants.
    const connection = await tenantStorage.run({ organizationId: null, bypass: true }, async () =>
      this.svc.findConnection(connectionId),
    );
    if (!connection || !connection.isActive || !connection.webhookSecret) {
      throw new UnauthorizedException('Webhook connection is not configured');
    }

    const signature = webhookSignatureHeader(req.headers, platform);
    if (!verifyWebhookSignature(connection.webhookSecret, req.rawBody, signature, platform)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    // Import with the connection's tenant so created customers/invoices are scoped correctly.
    return tenantStorage.run({ organizationId: connection.organizationId, bypass: false }, async () =>
      this.svc.importOrder(connectionId, body),
    );
  }
}
