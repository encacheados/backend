import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RemindersService } from './reminders.service';

@Module({
  imports: [PrismaModule, MailModule],
  providers: [RemindersService],
  exports: [RemindersService],
})
export class RemindersModule {}
