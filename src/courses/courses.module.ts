import { Module } from '@nestjs/common';
import { CollaboratorCoursesModule } from '../collaborator-courses/collaborator-courses.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ResourcesModule } from '../resources/resources.module';
import { CourseAccessService } from './access/course-access.service';
import { CourseModulesController } from './modules/course-modules.controller';
import { CourseModulesService } from './modules/course-modules.service';
import { CourseQuestionsController } from './questions/course-questions.controller';
import { CourseQuestionsService } from './questions/course-questions.service';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

@Module({
  imports: [PrismaModule, ResourcesModule, CollaboratorCoursesModule],
  controllers: [CoursesController, CourseModulesController, CourseQuestionsController],
  providers: [CoursesService, CourseAccessService, CourseModulesService, CourseQuestionsService],
  exports: [CoursesService],
})
export class CoursesModule {}
