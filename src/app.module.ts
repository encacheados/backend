import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { RequestLoggerModule } from './common/request-logger/request-logger.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { WorkspacesModule } from './workspaces/workspaces.module';

@Module({
  imports: [HealthModule, RequestLoggerModule, PrismaModule, AuthModule, WorkspacesModule],
})
export class AppModule {}
