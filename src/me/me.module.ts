import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module';
import { CoursesModule } from '../courses/courses.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { MeController } from './me.controller';

@Module({
  imports: [WorkspacesModule, AssignmentsModule, CoursesModule],
  controllers: [MeController],
})
export class MeModule {}
