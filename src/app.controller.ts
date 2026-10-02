import { Controller, Get } from '@nestjs/common';

export interface HelloResponse {
  message: string;
  version: string;
  timestamp: string;
}

@Controller()
export class AppController {
  @Get('hello')
  getHello(): HelloResponse {
    return {
      message: 'Hola desde el backend',
      // APP_VERSION la define el pipeline de CD con el tag del release.
      version: process.env.APP_VERSION ?? 'dev',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('health')
  getHealth(): { status: string } {
    return { status: 'ok' };
  }
}
