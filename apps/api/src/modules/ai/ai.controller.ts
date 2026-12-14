import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AiService } from './ai.service';

@ApiTags('ai')
@ApiBearerAuth()
@RequirePermissions('settings:view')
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('config')
  config() {
    return { configured: this.ai.configured(), provider: process.env.GOOGLE_VISION_API_KEY ? 'google-vision' : 'none' };
  }

  @Post('ocr-invoice')
  @RequirePermissions('purchases:view')
  async ocr(@Body() body: { image: string }, @CurrentUser() u: AuthUser) {
    const { text } = await this.ai.ocrImage(body.image);
    const parsed = this.ai.parseInvoiceText(text);
    return { text, parsed };
  }
}