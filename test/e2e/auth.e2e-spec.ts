import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';
import { randomUserData } from '../support/tenant-fixtures';

// Requiere Postgres con las migraciones aplicadas (npm run db:up && npm run db:deploy).
describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const emails: string[] = [];
  const password = 'secreto123';

  const newAccount = () => {
    const account = randomUserData();
    emails.push(account.email);
    return account;
  };

  const signup = (body: object) =>
    request(app.getHttpServer()).post('/api/auth/signup').send(body);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  describe('POST /api/auth/signup', () => {
    it('crea la cuenta sin pedir token ni X-Workspace-Id y sin exponer la contraseña', async () => {
      const account = newAccount();

      const { body } = await signup({ ...account, password }).expect(201);

      expect(body).toEqual({
        id: expect.any(String),
        ...account,
        accessToken: expect.any(String),
      });
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: body.id } });
      expect(stored.passHash).not.toBe(password);
    });

    it('entrega un token válido para una cuenta todavía sin workspaces', async () => {
      const { body } = await signup({ ...newAccount(), password }).expect(201);

      await request(app.getHttpServer())
        .get('/api/me/workspaces')
        .set('Authorization', `Bearer ${body.accessToken}`)
        .expect(200, []);
    });

    it('normaliza el email antes de guardarlo', async () => {
      const account = newAccount();

      const { body } = await signup({
        ...account,
        email: account.email.toUpperCase(),
        password,
      }).expect(201);

      expect(body.email).toBe(account.email);
    });

    it('permite iniciar sesión con la contraseña registrada', async () => {
      const account = newAccount();
      await signup({ ...account, password }).expect(201);

      const login = (candidate: string) =>
        request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ email: account.email, password: candidate });

      const { body } = await login(password).expect(200);
      expect(body).toEqual({ accessToken: expect.any(String) });
      await login('otra-clave-123').expect(401);
    });

    it('responde 409 si el email ya está registrado', async () => {
      const account = newAccount();
      await signup({ ...account, password }).expect(201);

      await signup({ ...randomUserData(), email: account.email, password }).expect(409);
    });

    it('responde 409 si el rut ya está registrado', async () => {
      const account = newAccount();
      await signup({ ...account, password }).expect(201);

      const other = newAccount();
      await signup({ ...other, rut: account.rut, password }).expect(409);
    });

    it('responde 400 si los datos no son válidos', async () => {
      await signup({ ...randomUserData(), rut: '12345678-9', password }).expect(400);
      await signup({ ...randomUserData(), password: 'corta' }).expect(400);
    });

    it('responde 400 si se intenta enviar un rol', async () => {
      await signup({ ...randomUserData(), password, role: 'admin' }).expect(400);
    });
  });
});
