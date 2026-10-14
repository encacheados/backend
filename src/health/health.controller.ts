import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/public.decorator';

export interface HelloResponse {
  message: string;
  version: string;
  timestamp: string;
}

@Public()
@Controller()
export class HealthController {
  @Get('hello')
  getHello(): HelloResponse {
    return {
      message: 'Hola desde el backend',
      // APP_VERSION se define como variable de entorno del servicio en Cloud Run.
      version: process.env.APP_VERSION ?? 'dev',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('health')
  getHealth(): { status: string } {
    return { status: 'ok' };
  }
}
