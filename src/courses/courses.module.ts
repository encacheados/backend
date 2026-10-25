import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CoursesService } from './courses.service';


@Module({
  imports: [PrismaModule],
  providers: [CoursesService],
  exports: [CoursesService],
})
export class CoursesModule {}
