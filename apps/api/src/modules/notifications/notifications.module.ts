import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { DueRemindersService } from './due-reminders.service';
import { PushController } from './push.controller';
import { PushService } from './push.service';

/** Push notifications to the field app. Global so any module can notify a user without importing it. */
@Global()
@Module({
  imports: [PrismaModule],
  controllers: [PushController],
  providers: [PushService, DueRemindersService],
  exports: [PushService, DueRemindersService],
})
export class NotificationsModule {}
