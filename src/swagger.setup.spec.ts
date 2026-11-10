import type { INestApplication } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import type { OpenAPIObject } from '@nestjs/swagger';
import { setupSwagger } from './swagger.setup';

describe('setupSwagger', () => {
  const app = {} as INestApplication;
  const document = { paths: {} } as OpenAPIObject;
  let createDocument: jest.SpyInstance;
  let setup: jest.SpyInstance;

  beforeEach(() => {
    createDocument = jest.spyOn(SwaggerModule, 'createDocument').mockReturnValue(document);
    setup = jest.spyOn(SwaggerModule, 'setup').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('publica la documentación en docs usando el prefijo global', () => {
    setupSwagger(app);
    expect(setup).toHaveBeenCalledWith('docs', app, document, { useGlobalPrefix: true });
  });

  it('declara el token Bearer y el header X-Workspace-Id como esquemas de seguridad', () => {
    setupSwagger(app);
    expect(createDocument).toHaveBeenCalledWith(
      app,
      expect.objectContaining({
        components: {
          securitySchemes: {
            bearer: expect.objectContaining({ type: 'http', scheme: 'bearer' }),
            workspace: { type: 'apiKey', in: 'header', name: 'X-Workspace-Id' },
          },
        },
      }),
    );
  });
});
