import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { RequestLoggerMiddleware } from './request-logger.middleware';

describe('RequestLoggerMiddleware', () => {
  let log: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => {
    log.mockRestore();
  });

  it('registra método, ruta, status y duración al terminar la respuesta', () => {
    const req = { method: 'GET', originalUrl: '/api/hello' } as Request;
    const res = Object.assign(new EventEmitter(), { statusCode: 200 }) as unknown as Response;
    const next = jest.fn();

    new RequestLoggerMiddleware().use(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();

    res.emit('finish');
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^GET \/api\/hello 200 \d+ms$/));
  });
});
