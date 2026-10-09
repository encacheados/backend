import type { INestApplication } from '@nestjs/common';

export function configureApp(app: INestApplication): void {
  // Orígenes permitidos para el frontend (separados por coma).
  const origins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim());
  app.enableCors({ origin: origins });

  app.setGlobalPrefix('api');
}
