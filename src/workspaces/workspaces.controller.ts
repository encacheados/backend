import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ApiWorkspace } from '../common/swagger/api-workspace.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { UserResponse } from '../users/user.response';
import { AddMemberDto } from './dto/add-member.dto';
import { ListMembersQueryDto } from './dto/list-members-query.dto';
import { LookupMemberQueryDto } from './dto/lookup-member-query.dto';
import { WorkspaceAdminGuard } from './workspace-admin.guard';
import { WorkspaceContext, WorkspaceMemberList } from './workspace.response';
import { WorkspacesService } from './workspaces.service';

@ApiTags('workspaces')
@ApiWorkspace()
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Post('members')
  @UseGuards(WorkspaceAdminGuard)
  addMember(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddMemberDto,
  ): Promise<UserResponse> {
    return this.workspacesService.addMember(workspaceId, user.id, dto);
  }

  @Get('members')
  @UseGuards(WorkspaceAdminGuard)
  listMembers(@Query() query: ListMembersQueryDto): Promise<WorkspaceMemberList> {
    return this.workspacesService.listMembers(query);
  }

  @Get('members/lookup')
  @UseGuards(WorkspaceAdminGuard)
  lookupMember(@Query() { rut }: LookupMemberQueryDto): Promise<UserResponse> {
    return this.workspacesService.lookupUserByRut(rut);
  }

  @Get('context')
  getContext(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<WorkspaceContext> {
    return this.workspacesService.getContext(user, workspaceId);
  }
}
