import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module';
import { CoursesModule } from '../courses/courses.module';
import { ProgressModule } from '../progress/progress.module';
import { UsersModule } from '../users/users.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { MeController } from './me.controller';

@Module({
  imports: [WorkspacesModule, AssignmentsModule, CoursesModule, ProgressModule, UsersModule],
  controllers: [MeController],
})
export class MeModule {}
