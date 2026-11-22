import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CollaboratorMetricsService } from './collaborator-metrics.service';
import { CollaboratorMetricsResponse, TeamMetricsResponse } from './me-metrics.response';
import { COLLABORATOR_METRICS_ERRORS, TEAM_METRICS_ERRORS } from './progress-api-errors';
import { TeamMetricsService } from './team-metrics.service';

@ApiTags('metrics')
@ApiWorkspace()
@UseGuards(WorkspaceAdminGuard)
@Controller('metrics')
export class MetricsController {
  constructor(
    private readonly collaboratorMetrics: CollaboratorMetricsService,
    private readonly teamMetrics: TeamMetricsService,
  ) {}

  @ApiWorkspaceErrors(COLLABORATOR_METRICS_ERRORS)
  @Get('collaborators/:userId')
  getCollaborator(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<CollaboratorMetricsResponse> {
    return this.collaboratorMetrics.summarize(userId);
  }

  @ApiWorkspaceErrors(TEAM_METRICS_ERRORS)
  @Get('teams/:teamId')
  getTeam(@Param('teamId', ParseUUIDPipe) teamId: string): Promise<TeamMetricsResponse> {
    return this.teamMetrics.summarize(teamId);
  }
}
