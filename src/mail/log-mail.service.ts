import { Logger } from '@nestjs/common';
import { MailMessage, MailService } from './mail.service';

export class LogMailService extends MailService {
  private readonly logger = new Logger(LogMailService.name);
  readonly sent: MailMessage[] = [];

  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    this.logger.log(`Correo a ${message.to}: ${message.subject}`);
  }

  clear(): void {
    this.sent.length = 0;
  }
}
