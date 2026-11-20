import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RemindersController } from './reminders.controller';
import { RemindersJob } from './reminders.job';
import { RemindersService } from './reminders.service';

@Module({
  imports: [PrismaModule, MailModule],
  controllers: [RemindersController],
  providers: [RemindersService, RemindersJob],
  exports: [RemindersService],
})
export class RemindersModule {}
