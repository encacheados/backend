import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { RequestLoggerModule } from './common/request-logger/request-logger.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { WorkspacesModule } from './workspaces/workspaces.module';
import { TenantModule } from './common/tenant/tenant.module';
import { CoursesModule } from './courses/courses.module';
import { MeModule } from './me/me.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { ResourcesModule } from './resources/resources.module';
import { ProgressModule } from './progress/progress.module';
import { CertificatesModule } from './certificates/certificates.module';

@Module({
  imports: [
    HealthModule,
    RequestLoggerModule,
    TenantModule,
    PrismaModule,
    AuthModule,
    WorkspacesModule,
    CoursesModule,
    MeModule,
    DashboardModule,
    ResourcesModule,
    ProgressModule,
    CertificatesModule,
  ],
})
export class AppModule {}
