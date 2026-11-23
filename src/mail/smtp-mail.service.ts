import { createTransport, Transporter } from 'nodemailer';
import { MailMessage, MailService } from './mail.service';

export interface SmtpConfig {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  from: string;
}

const IMPLICIT_TLS_PORT = 465;

export class SmtpMailService extends MailService {
  private readonly transporter: Transporter;

  constructor(
    private readonly config: SmtpConfig,
    transporter?: Transporter,
  ) {
    super();
    this.transporter = transporter ?? createTransport(toTransportOptions(config));
  }

  async send(message: MailMessage): Promise<void> {
    await this.transporter.sendMail({ from: this.config.from, ...message });
  }
}

function toTransportOptions(config: SmtpConfig) {
  const auth = config.user ? { user: config.user, pass: config.pass } : undefined;
  return {
    host: config.host,
    port: config.port,
    secure: config.port === IMPLICIT_TLS_PORT,
    auth,
  };
}
