import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';
import { MeController } from '../me/me.controller';
import { WorkspaceAdminGuard } from './workspace-admin.guard';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';

@Module({
  imports: [PrismaModule, UsersModule],
  controllers: [WorkspacesController, MeController],
  providers: [WorkspacesService, WorkspaceAdminGuard],
  exports: [WorkspacesService, WorkspaceAdminGuard],
})
export class WorkspacesModule {}
