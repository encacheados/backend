import { Controller, Get, Logger, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { HealthTokenGuard } from './health-token.guard';

export interface HelloResponse {
  message: string;
  version: string;
  timestamp: string;
}

const DB_TIMEOUT_MS = 5000;

@ApiExcludeController()
@Public()
@Controller()
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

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

  @Get('health/db')
  @UseGuards(HealthTokenGuard)
  async getDbHealth(): Promise<{ status: string }> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), DB_TIMEOUT_MS);
    });

    try {
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
      return { status: 'ok' };
    } catch (error) {
      // El detalle queda en los logs; la respuesta no expone nada de la base.
      this.logger.error(`Health de la base falló: ${(error as Error).message}`);
      throw new ServiceUnavailableException({ status: 'error' });
    } finally {
      clearTimeout(timer);
    }
  }
}
