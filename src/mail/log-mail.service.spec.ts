import { Logger } from '@nestjs/common';
import { LogMailService } from './log-mail.service';

describe('LogMailService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('guarda los correos enviados y clear los borra', async () => {
    const service = new LogMailService();
    const message = { to: 'ana@trace.test', subject: 'Hola', text: 'texto' };

    await service.send(message);

    expect(service.sent).toEqual([message]);
    service.clear();
    expect(service.sent).toEqual([]);
  });
});
