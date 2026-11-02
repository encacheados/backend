import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;
  const prisma = { $queryRaw: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    delete process.env.APP_VERSION;
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: prisma }],
    }).compile();
    controller = moduleRef.get(HealthController);
  });

  afterEach(() => {
    delete process.env.APP_VERSION;
  });

  it('responde el saludo con la versión desplegada', () => {
    process.env.APP_VERSION = 'v0.1.0';
    const response = controller.getHello();
    expect(response.message).toBe('Hola desde el backend');
    expect(response.version).toBe('v0.1.0');
  });

  it('usa "dev" como versión si no hay APP_VERSION', () => {
    expect(controller.getHello().version).toBe('dev');
  });

  it('incluye la fecha actual en formato ISO', () => {
    const before = Date.now();
    const { timestamp } = controller.getHello();
    const after = Date.now();

    expect(new Date(timestamp).toISOString()).toBe(timestamp);
    expect(new Date(timestamp).getTime()).toBeGreaterThanOrEqual(before);
    expect(new Date(timestamp).getTime()).toBeLessThanOrEqual(after);
  });

  it('expone un health check', () => {
    expect(controller.getHealth()).toEqual({ status: 'ok' });
  });

  describe('health de la base', () => {
    beforeEach(() => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('responde ok si la base contesta', async () => {
      prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);
      await expect(controller.getDbHealth()).resolves.toEqual({ status: 'ok' });
    });

    it('responde 503 sin detalles si la base falla', async () => {
      prisma.$queryRaw.mockRejectedValue(new Error('connect ECONNREFUSED db.neon.tech'));
      const error = await controller.getDbHealth().catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getResponse()).toEqual({ status: 'error' });
    });

    it('responde 503 si la base no contesta a tiempo', async () => {
      jest.useFakeTimers();
      prisma.$queryRaw.mockReturnValue(new Promise(() => undefined));
      const pending = controller.getDbHealth().catch((e: unknown) => e);

      await jest.advanceTimersByTimeAsync(5000);
      expect(await pending).toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
