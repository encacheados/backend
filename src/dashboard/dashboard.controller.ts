import { Controller, Get, UseGuards } from '@nestjs/common';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { DashboardService, SummaryResponse } from './dashboard.service';


@UseGuards(WorkspaceAdminGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService
  ) {}

  @Get('summary')
  getSummary(): Promise<SummaryResponse> {
    return this.dashboardService.getSummary();
  }
}
