import type { Transporter } from 'nodemailer';
import { SmtpMailService } from './smtp-mail.service';

describe('SmtpMailService', () => {
  it('envía el correo con el remitente configurado', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    const transporter = { sendMail } as unknown as Transporter;
    const service = new SmtpMailService(
      { host: 'smtp.test', port: 587, from: 'Trace <no-reply@trace.test>' },
      transporter,
    );

    await service.send({
      to: 'ana@trace.test',
      subject: 'Hola',
      text: 'texto',
      html: '<p>html</p>',
    });

    expect(sendMail).toHaveBeenCalledWith({
      from: 'Trace <no-reply@trace.test>',
      to: 'ana@trace.test',
      subject: 'Hola',
      text: 'texto',
      html: '<p>html</p>',
    });
  });

  it('propaga los errores del transporte', async () => {
    const error = new Error('SMTP caído');
    const transporter = {
      sendMail: jest.fn().mockRejectedValue(error),
    } as unknown as Transporter;
    const service = new SmtpMailService(
      { host: 'smtp.test', port: 587, from: 'a@trace.test' },
      transporter,
    );

    await expect(service.send({ to: 'b@trace.test', subject: 's', text: 't' })).rejects.toBe(error);
  });
});
