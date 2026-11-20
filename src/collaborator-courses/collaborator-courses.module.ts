import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CollaboratorCoursesService } from './collaborator-courses.service';

@Module({
  imports: [PrismaModule],
  providers: [CollaboratorCoursesService],
  exports: [CollaboratorCoursesService],
})
export class CollaboratorCoursesModule {}
