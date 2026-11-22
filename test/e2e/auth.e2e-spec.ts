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

  describe('PATCH /api/me', () => {
    const registered = async () => {
      const account = newAccount();
      const { body } = await signup({ ...account, password }).expect(201);
      return { account, id: body.id as string, token: `Bearer ${body.accessToken}` };
    };
    const updateMe = (token: string, body: object) =>
      request(app.getHttpServer()).patch('/api/me').set('Authorization', token).send(body);

    it('edita los datos propios sin pedir X-Workspace-Id', async () => {
      const { account, id, token } = await registered();

      await updateMe(token, { name: 'Nombre Nuevo' }).expect(200, {
        id,
        name: 'Nombre Nuevo',
        email: account.email,
        rut: account.rut,
      });
    });

    it('normaliza el email nuevo y permite iniciar sesión con él', async () => {
      const { token } = await registered();
      const email = newAccount().email;

      await updateMe(token, { email: `  ${email.toUpperCase()} ` }).expect(200);

      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password })
        .expect(200);
    });

    it('responde 400 si se intenta cambiar la contraseña', async () => {
      const { account, token } = await registered();

      await updateMe(token, { password: 'otra-clave-123' }).expect(400);

      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: account.email, password })
        .expect(200);
    });

    it('no expone la contraseña en la respuesta', async () => {
      const { token } = await registered();

      const { body } = await updateMe(token, { name: 'Nombre Nuevo' }).expect(200);

      expect(body).not.toHaveProperty('password');
      expect(body).not.toHaveProperty('passHash');
    });

    it('responde 400 si se intenta cambiar el rut', async () => {
      const { account, id, token } = await registered();

      await updateMe(token, { rut: newAccount().rut }).expect(400);

      await expect(prisma.user.findUnique({ where: { id } })).resolves.toMatchObject({
        rut: account.rut,
      });
    });

    it('responde 400 si el body está vacío', async () => {
      const { token } = await registered();

      await updateMe(token, {}).expect(400);
    });

    it('responde 400 si algún campo no cumple sus reglas', async () => {
      const { token } = await registered();

      await updateMe(token, { email: 'no-es-email' }).expect(400);
      await updateMe(token, { name: '   ' }).expect(400);
    });

    it('responde 409 si otra cuenta ya usa ese email', async () => {
      const { token } = await registered();
      const other = await registered();

      await updateMe(token, { email: other.account.email }).expect(409);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer()).patch('/api/me').send({ name: 'x' }).expect(401);
    });
  });

  describe('PATCH /api/me/password', () => {
    const registered = async () => {
      const account = newAccount();
      const { body } = await signup({ ...account, password }).expect(201);
      return { account, token: `Bearer ${body.accessToken}` };
    };
    const changePassword = (token: string, body: object) =>
      request(app.getHttpServer()).patch('/api/me/password').set('Authorization', token).send(body);
    const login = (email: string, pass: string) =>
      request(app.getHttpServer()).post('/api/auth/login').send({ email, password: pass });

    it('cambia la contraseña y deja de aceptar la anterior', async () => {
      const { account, token } = await registered();

      await changePassword(token, { currentPassword: password, newPassword: 'otra-clave-123' })
        .expect(204, '');

      await login(account.email, 'otra-clave-123').expect(200);
      await login(account.email, password).expect(401);
    });

    it('responde 400 sin cambiarla si la contraseña actual no es correcta', async () => {
      const { account, token } = await registered();

      await changePassword(token, { currentPassword: 'incorrecta', newPassword: 'otra-clave-123' })
        .expect(400)
        .expect(({ body }) => expect(body.message).toBe('La contraseña actual no es correcta'));

      await login(account.email, password).expect(200);
    });

    it('responde 400 si falta la contraseña actual o la nueva no cumple sus reglas', async () => {
      const { token } = await registered();

      await changePassword(token, { newPassword: 'otra-clave-123' }).expect(400);
      await changePassword(token, { currentPassword: password, newPassword: 'corta' }).expect(400);
      await changePassword(token, { currentPassword: password }).expect(400);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer())
        .patch('/api/me/password')
        .send({ currentPassword: password, newPassword: 'otra-clave-123' })
        .expect(401);
    });
  });
});
