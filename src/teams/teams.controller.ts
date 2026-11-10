import { Body, Controller, Get, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ApiWorkspace } from '../common/swagger/api-workspace.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { AssignMembersDto } from './dto/assign-members.dto';
import { CreateTeamDto } from './dto/create-team.dto';
import { ListTeamsQueryDto } from './dto/list-teams-query.dto';
import { TeamCreationResponse, TeamList } from './team.response';
import { TeamsService } from './teams.service';

@ApiTags('teams')
@ApiWorkspace()
@UseGuards(WorkspaceAdminGuard)
@Controller('teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Get()
  list(@Query() query: ListTeamsQueryDto): Promise<TeamList> {
    return this.teamsService.listTeams(query);
  }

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
