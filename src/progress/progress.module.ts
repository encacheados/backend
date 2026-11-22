import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CollaboratorMetricsService } from './collaborator-metrics.service';
import { CourseCompletionService } from './course-completion.service';
import { MeMetricsService } from './me-metrics.service';
import { MetricsController } from './metrics.controller';
import { ProgressController } from './progress.controller';
import { ProgressService } from './progress.service';
import { TeamMetricsService } from './team-metrics.service';

@Module({
  imports: [PrismaModule],
  controllers: [ProgressController, MetricsController],
  providers: [
    ProgressService,
    CourseCompletionService,
    MeMetricsService,
    CollaboratorMetricsService,
    TeamMetricsService,
  ],
  exports: [CourseCompletionService, MeMetricsService],
})
export class ProgressModule {}
