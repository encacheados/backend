import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';

describe('App (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.HEALTH_TOKEN = 'token-e2e';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.HEALTH_TOKEN;
  });

  it('GET /api/health responde ok', async () => {
    const response = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('GET /api/hello devuelve saludo, versión y timestamp', async () => {
    const response = await request(app.getHttpServer()).get('/api/hello').expect(200);
    expect(response.body.message).toBe('Hola desde el backend');
    expect(typeof response.body.version).toBe('string');
    expect(new Date(response.body.timestamp).toISOString()).toBe(response.body.timestamp);
  });

  it('GET /health sin el prefijo api responde 404', async () => {
    await request(app.getHttpServer()).get('/health').expect(404);
  });

  it('GET /api/health/db sin token responde 401', async () => {
    await request(app.getHttpServer()).get('/api/health/db').expect(401);
  });

  it('GET /api/health/db con token responde ok', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/health/db')
      .set('X-Health-Token', 'token-e2e')
      .expect(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
