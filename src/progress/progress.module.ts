import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CourseCompletionService } from './course-completion.service';
import { ProgressController } from './progress.controller';
import { ProgressService } from './progress.service';

@Module({
  imports: [PrismaModule],
  controllers: [ProgressController],
  providers: [ProgressService, CourseCompletionService],
  exports: [CourseCompletionService],
})
export class ProgressModule {}
