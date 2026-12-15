import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AnyAuthenticated, AuthUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorators';
import { AssistantService } from './assistant.service';
import { toolsFor } from './assistant.tools';
import { ChatDto } from './dto/assistant.dto';

@ApiTags('assistant')
@ApiBearerAuth()
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  /** Any signed-in user may chat; each data tool is offered only if the user holds its permission. */
  @Get('config')
  @AnyAuthenticated()
  config(@CurrentUser() user: AuthUser) {
    return { configured: this.assistant.configured(), provider: 'gemini', tools: toolsFor(user).map((t) => t.name) };
  }

  @Post('chat')
  @AnyAuthenticated()
  @RateLimit('report', 'assistant')
  async chat(@Body() dto: ChatDto, @CurrentUser() user: AuthUser) {
    const last = dto.messages[dto.messages.length - 1];
    if (last.role !== 'user') return { reply: '', toolsUsed: [] };
    return this.assistant.chat(dto.messages, user);
  }
}
