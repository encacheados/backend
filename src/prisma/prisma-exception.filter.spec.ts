import { ArgumentsHost, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaExceptionFilter } from './prisma-exception.filter';

describe('PrismaExceptionFilter', () => {
  let logError: jest.SpyInstance;
  const response = { status: jest.fn(), json: jest.fn() };
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;

  beforeEach(() => {
    jest.resetAllMocks();
    response.status.mockReturnValue(response);
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    logError.mockRestore();
  });

  it('responde 500 sin exponer el detalle del error', () => {
    const error = new Prisma.PrismaClientKnownRequestError('detalle interno', {
      code: 'P2003',
      clientVersion: 'test',
    });

    new PrismaExceptionFilter().catch(error, host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({
      message: 'Error interno al acceder a la base de datos',
      error: 'Internal Server Error',
      statusCode: 500,
    });
  });

  it('registra el mensaje y el stack del error original', () => {
    const error = new Prisma.PrismaClientUnknownRequestError('conexión perdida', {
      clientVersion: 'test',
    });

    new PrismaExceptionFilter().catch(error, host);

    expect(logError).toHaveBeenCalledWith('conexión perdida', error.stack);
  });
});
