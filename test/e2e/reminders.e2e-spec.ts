import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { setupSwagger } from '../../src/swagger.setup';

describe('Disparo de recordatorios (e2e)', () => {
  let app: INestApplication;
  const path = '/api/internal/reminders/run';

  beforeAll(async () => {
    process.env.REMINDERS_TOKEN = 'token-recordatorios-e2e';
    process.env.MAIL_DRIVER = 'log';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    setupSwagger(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.REMINDERS_TOKEN;
  });

  it('sin token responde 401', async () => {
    await request(app.getHttpServer()).post(path).expect(401);
  });

  it('con un token incorrecto responde 401', async () => {
    await request(app.getHttpServer()).post(path).set('X-Reminders-Token', 'otro').expect(401);
  });

  it('el token de health no sirve para este endpoint', async () => {
    process.env.HEALTH_TOKEN = 'token-health-e2e';
    await request(app.getHttpServer())
      .post(path)
      .set('X-Health-Token', 'token-health-e2e')
      .expect(401);
    delete process.env.HEALTH_TOKEN;
  });

  it('con token responde 200 con los contadores de la corrida', async () => {
    const response = await request(app.getHttpServer())
      .post(path)
      .set('X-Reminders-Token', 'token-recordatorios-e2e')
      .expect(200);

    expect(response.body).toEqual({
      sent: expect.any(Number),
      skipped: expect.any(Number),
      failed: expect.any(Number),
    });
  });

  it('no aparece en Swagger', async () => {
    const document = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(Object.keys(document.body.paths)).not.toContain(path);
  });
});
