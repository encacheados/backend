import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { RequestLoggerModule } from './common/request-logger/request-logger.module';

@Module({
  imports: [HealthModule, RequestLoggerModule],
})
export class AppModule {}
