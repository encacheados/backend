import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RemindersJob } from './reminders.job';
import { RemindersService } from './reminders.service';

@Module({
  imports: [PrismaModule, MailModule],
  providers: [RemindersService, RemindersJob],
  exports: [RemindersService],
})
export class RemindersModule {}
