import { Module } from '@nestjs/common';
import { CollaboratorCoursesModule } from '../collaborator-courses/collaborator-courses.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ProgressModule } from '../progress/progress.module';
import { ResourcesModule } from '../resources/resources.module';
import { CourseAccessService } from './access/course-access.service';
import { CourseAttemptsController } from './attempts/course-attempts.controller';
import { CourseAttemptsService } from './attempts/course-attempts.service';
import { CourseModulesController } from './modules/course-modules.controller';
import { CourseModulesService } from './modules/course-modules.service';
import { CourseQuestionsController } from './questions/course-questions.controller';
import { CourseQuestionsService } from './questions/course-questions.service';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

@Module({
  imports: [PrismaModule, ResourcesModule, CollaboratorCoursesModule, ProgressModule],
  controllers: [
    CoursesController,
    CourseModulesController,
    CourseQuestionsController,
    CourseAttemptsController,
  ],
  providers: [
    CoursesService,
    CourseAccessService,
    CourseModulesService,
    CourseQuestionsService,
    CourseAttemptsService,
  ],
  exports: [CoursesService],
})
export class CoursesModule {}
