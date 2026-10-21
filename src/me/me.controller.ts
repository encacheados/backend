import { Controller, Get } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { SkipTenant } from '../common/tenant/skip-tenant.decorator';
import { UserWorkspaceSummary, WorkspacesService } from '../workspaces/workspaces.service';

@SkipTenant()
@Controller('me')
export class MeController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Get('workspaces')
  listWorkspaces(@CurrentUser() user: AuthenticatedUser): Promise<UserWorkspaceSummary[]> {
    return this.workspacesService.listForUser(user.id);
  }
}
