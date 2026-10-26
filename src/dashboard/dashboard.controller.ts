import { Controller, Get, UseGuards } from '@nestjs/common';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { DashboardService, SummaryResponse } from './dashboard.service';
import { TeamComplianceResponse, TeamsService } from '../teams/teams.service';


@UseGuards(WorkspaceAdminGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly teamsService: TeamsService,
  ) {}

  @Get('summary')
  getSummary(): Promise<SummaryResponse> {
    return this.dashboardService.getSummary();
  }

  @Get('team-compliance')
  getTeamCompliance(): Promise<TeamComplianceResponse[]> {
    return this.teamsService.getCompliance();
  }

}
