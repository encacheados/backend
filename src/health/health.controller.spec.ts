import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();
    controller = moduleRef.get(HealthController);
  });

  it('responde el saludo con la versión desplegada', () => {
    process.env.APP_VERSION = 'v0.1.0';
    const response = controller.getHello();
    expect(response.message).toBe('Hola desde el backend');
    expect(response.version).toBe('v0.1.0');
    delete process.env.APP_VERSION;
  });

  it('usa "dev" como versión si no hay APP_VERSION', () => {
    expect(controller.getHello().version).toBe('dev');
  });

  it('expone un health check', () => {
    expect(controller.getHealth()).toEqual({ status: 'ok' });
  });
});
