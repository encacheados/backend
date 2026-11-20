import { Module } from '@nestjs/common';
import { createMailService } from './mail.factory';
import { MailService } from './mail.service';

@Module({
  providers: [{ provide: MailService, useFactory: () => createMailService(process.env) }],
  exports: [MailService],
})
export class MailModule {}
