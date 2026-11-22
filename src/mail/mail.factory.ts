import { LogMailService } from './log-mail.service';
import { MailService } from './mail.service';
import { SmtpMailService } from './smtp-mail.service';

const DEFAULT_SMTP_PORT = 587;

export function createMailService(env: NodeJS.ProcessEnv): MailService {
  const driver = env.MAIL_DRIVER || 'log';

  if (driver === 'log') {
    return new LogMailService();
  }
  if (driver !== 'smtp') {
    throw new Error(`MAIL_DRIVER inválido: ${driver} (usar smtp o log)`);
  }
  if (!env.SMTP_HOST || !env.MAIL_FROM) {
    throw new Error('Con MAIL_DRIVER=smtp hay que definir SMTP_HOST y MAIL_FROM');
  }
  return new SmtpMailService({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT) || DEFAULT_SMTP_PORT,
    user: env.SMTP_USER || undefined,
    pass: env.SMTP_PASS || undefined,
    from: env.MAIL_FROM,
  });
}
