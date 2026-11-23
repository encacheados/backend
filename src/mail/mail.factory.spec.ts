import { LogMailService } from './log-mail.service';
import { createMailService } from './mail.factory';
import { SmtpMailService } from './smtp-mail.service';

describe('createMailService', () => {
  it('sin driver devuelve LogMailService', () => {
    expect(createMailService({})).toBeInstanceOf(LogMailService);
  });

  it('con smtp, host y remitente devuelve SmtpMailService', () => {
    const mail = createMailService({
      MAIL_DRIVER: 'smtp',
      SMTP_HOST: 'smtp.test',
      MAIL_FROM: 'Trace <no-reply@trace.test>',
    });

    expect(mail).toBeInstanceOf(SmtpMailService);
  });

  it.each([
    { MAIL_DRIVER: 'smtp', MAIL_FROM: 'a@trace.test' },
    { MAIL_DRIVER: 'smtp', SMTP_HOST: 'smtp.test' },
  ])('con smtp incompleto lanza error (%p)', (env) => {
    expect(() => createMailService(env)).toThrow('SMTP_HOST y MAIL_FROM');
  });

  it('con un driver desconocido lanza error', () => {
    expect(() => createMailService({ MAIL_DRIVER: 'ses' })).toThrow('MAIL_DRIVER inválido');
  });
});
