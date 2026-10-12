import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { RequestLoggerModule } from './common/request-logger/request-logger.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [HealthModule, RequestLoggerModule, PrismaModule],
})
export class AppModule {}
