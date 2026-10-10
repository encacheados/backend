import { Test } from '@nestjs/testing';
import { AppController } from './app.controller';

describe('AppController', () => {
  let controller: AppController;

  beforeEach(async () => {
    delete process.env.APP_VERSION;
    const moduleRef = await Test.createTestingModule({
      controllers: [AppController],
    }).compile();
    controller = moduleRef.get(AppController);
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
});
