import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AnyAuthenticated, AuthUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { RegisterPushDeviceDto, RemovePushDeviceDto } from './dto/push.dto';
import { PushService } from './push.service';

@ApiTags('push')
@ApiBearerAuth()
@Controller('push/devices')
export class PushController {
  constructor(private readonly push: PushService) {}

  /** The signed-in user's phone asks to receive notifications. */
  @Post()
  @HttpCode(204)
  @AnyAuthenticated()
  async register(@Body() dto: RegisterPushDeviceDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.push.register(user.id, dto.token, dto.platform);
  }

  /** Called on sign-out, so the phone stops receiving this user's notifications. */
  @Post('remove')
  @HttpCode(204)
  @AnyAuthenticated()
  async remove(@Body() dto: RemovePushDeviceDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.push.remove(user.id, dto.token);
  }
}
