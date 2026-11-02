import type { INestApplication } from '@nestjs/common';
import { configureApp } from './app.setup';

describe('configureApp', () => {
  let enableCors: jest.Mock;
  let setGlobalPrefix: jest.Mock;
  let app: INestApplication;

  beforeEach(() => {
    delete process.env.CORS_ORIGIN;
    enableCors = jest.fn();
    setGlobalPrefix = jest.fn();
    app = { enableCors, setGlobalPrefix } as unknown as INestApplication;
  });

  afterEach(() => {
    delete process.env.CORS_ORIGIN;
  });

  it('permite el frontend local si no hay CORS_ORIGIN', () => {
    configureApp(app);
    expect(enableCors).toHaveBeenCalledWith({ origin: ['http://localhost:5173'] });
  });

  it('separa CORS_ORIGIN por comas y quita los espacios', () => {
    process.env.CORS_ORIGIN = 'https://a.com, https://b.com ';
    configureApp(app);
    expect(enableCors).toHaveBeenCalledWith({ origin: ['https://a.com', 'https://b.com'] });
  });

  it('usa "api" como prefijo global', () => {
    configureApp(app);
    expect(setGlobalPrefix).toHaveBeenCalledWith('api');
  });
});
