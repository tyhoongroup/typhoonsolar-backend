import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { FcmNotificationService } from './fcm.service';
import { SlaCronService } from './sla-cron.service';
import { NotificationsController } from './notifications.controller';

@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [NotificationsController],
  providers: [FcmNotificationService, SlaCronService],
  exports: [FcmNotificationService],
})
export class NotificationsModule {}

