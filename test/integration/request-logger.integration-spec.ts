import { Controller, Get, Logger } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { RequestLoggerModule } from '../../src/common/request-logger/request-logger.module';

@Controller()
class PingController {
  @Get('ping')
  ping(): { pong: boolean } {
    return { pong: true };
  }
}

describe('RequestLoggerModule (integración)', () => {
  const requestLog = expect.stringMatching(/^GET \/ping 200 \d+ms$/);
  let app: INestApplication;
  let log: jest.SpyInstance;


  async function createApp(): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      imports: [RequestLoggerModule],
      controllers: [PingController],
    }).compile();
    const nestApp = moduleRef.createNestApplication();
    await nestApp.init();
    return nestApp;
  }

  beforeEach(() => {
    delete process.env.REQUEST_LOGGING;
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(async () => {
    delete process.env.REQUEST_LOGGING;
    log.mockRestore();
    await app.close();
  });

  it('registra cada request cuando REQUEST_LOGGING=true', async () => {
    process.env.REQUEST_LOGGING = 'true';
    app = await createApp();

    await request(app.getHttpServer()).get('/ping').expect(200);

    expect(log).toHaveBeenCalledWith(requestLog);
  });

  it('no registra nada si REQUEST_LOGGING no está activado', async () => {
    app = await createApp();

    await request(app.getHttpServer()).get('/ping').expect(200);

    expect(log).not.toHaveBeenCalledWith(requestLog);
  });
});
