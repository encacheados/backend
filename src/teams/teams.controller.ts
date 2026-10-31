import { Body, Controller, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { AssignMembersDto } from './dto/assign-members.dto';
import { CreateTeamDto } from './dto/create-team.dto';
import { TeamCreationResponse, TeamsService } from './teams.service';

@UseGuards(WorkspaceAdminGuard)
@Controller('teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Post()
  create(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTeamDto,
  ): Promise<TeamCreationResponse> {
    return this.teamsService.createTeam(workspaceId, user.id, dto.name, dto.membersIds);
  }

  @Patch('assign-members')
  assignMembers(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignMembersDto,
  ): Promise<void> {
    return this.teamsService.assignMembers(workspaceId, user.id, dto.teamId, dto.membersIds);
  }
}
