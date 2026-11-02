import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ResourcesModule } from '../resources/resources.module';
import { CourseAccessService } from './course-access.service';
import { CourseModulesController } from './course-modules.controller';
import { CourseModulesService } from './course-modules.service';
import { CourseQuestionsController } from './course-questions.controller';
import { CourseQuestionsService } from './course-questions.service';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

@Module({
  imports: [PrismaModule, ResourcesModule],
  controllers: [CoursesController, CourseModulesController, CourseQuestionsController],
  providers: [CoursesService, CourseAccessService, CourseModulesService, CourseQuestionsService],
  exports: [CoursesService],
})
export class CoursesModule {}
