import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { setupSwagger } from '../../src/swagger.setup';

describe('OpenAPI (e2e)', () => {
  let app: INestApplication;
  let document: Record<string, any>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    setupSwagger(app);
    await app.init();

    const response = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    document = response.body;
  });

  afterAll(async () => {
    await app.close();
  });

  it('sirve Swagger UI sin token', async () => {
    await request(app.getHttpServer()).get('/api/docs').expect(200);
  });

  it('documenta las rutas de la API con el prefijo global', () => {
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/api/auth/login',
        '/api/me/workspaces',
        '/api/courses',
        '/api/workspaces/members/lookup',
        '/api/dashboard/deadlines',
      ]),
    );
  });

  it('excluye las rutas operacionales y de almacenamiento local', () => {
    const paths = Object.keys(document.paths);
    expect(paths.some((path) => path.startsWith('/api/health'))).toBe(false);
    expect(paths.some((path) => path.startsWith('/api/hello'))).toBe(false);
    expect(paths.some((path) => path.startsWith('/api/local-storage'))).toBe(false);
  });

  it('no exige seguridad en las rutas públicas', () => {
    expect(document.paths['/api/auth/login'].post.security).toBeUndefined();
    expect(document.paths['/api/auth/signup'].post.security).toBeUndefined();
  });

  it('exige solo el token en las rutas sin workspace', () => {
    expect(document.paths['/api/me/workspaces'].get.security).toEqual([{ bearer: [] }]);
  });

  it('exige el token y el workspace juntos en las rutas de workspace', () => {
    expect(document.paths['/api/courses'].get.security).toEqual([{ bearer: [], workspace: [] }]);
    expect(document.paths['/api/me/courses'].get.security).toEqual([
      { bearer: [], workspace: [] },
    ]);
  });

  it('describe la forma de las respuestas', () => {
    expect(document.paths['/api/courses'].get.responses['200'].content['application/json'].schema)
      .toEqual({ $ref: '#/components/schemas/CourseList' });
    expect(document.components.schemas.CourseSummary.properties).toEqual(
      expect.objectContaining({
        status: expect.objectContaining({ enum: ['draft', 'published', 'retired'] }),
        instructor: expect.objectContaining({ nullable: true }),
      }),
    );
  });

  it('documenta los errores con su forma y un ejemplo por causa', () => {
    const conflict = document.paths['/api/teams'].post.responses['409'];
    expect(conflict.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/ErrorResponse',
    });
    expect(Object.values(conflict.content['application/json'].examples)).toEqual([
      expect.objectContaining({
        value: {
          statusCode: 409,
          message: 'Otro equipo del workspace tiene el mismo nombre',
          error: 'Conflict',
        },
      }),
    ]);
  });

  it('mantiene el 403 de admin junto al de membresía en las rutas de admin', () => {
    const forbidden = document.paths['/api/teams'].post.responses['403'].description;
    expect(forbidden).toContain('No eres admin del workspace');
    expect(forbidden).toContain('No eres miembro activo del workspace');
  });

  it('marca como opcionales los campos con valor por defecto', () => {
    const skip = document.paths['/api/courses'].get.parameters.find(
      ({ name }: { name: string }) => name === 'skip',
    );
    expect(skip).toEqual(expect.objectContaining({ required: false }));
    expect(document.components.schemas.AddMemberDto.required).toEqual(['rut']);
  });
});
