import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export const WORKSPACE_SECURITY = 'workspace';

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('TRACE API')
    .setVersion('0.1.0')
    .setDescription(
      [
        'Las reglas de negocio de cada ruta están en `API.md`.',
        '',
        'Además de los errores que indica cada ruta, cualquiera puede responder `404` si la ruta',
        'no existe y `500` ante un error no controlado.',
      ].join('\n'),
    )
    .addBearerAuth()
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-Workspace-Id' }, WORKSPACE_SECURITY)
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, { useGlobalPrefix: true });
}
