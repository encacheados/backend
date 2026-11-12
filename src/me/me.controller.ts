import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ApiErrors, INVALID_TOKEN } from '../common/swagger/api-errors.decorator';
import { ApiWorkspace } from '../common/swagger/api-workspace.decorator';
import { CurrentRole } from '../common/tenant/current-role.decorator';
import { SkipTenant } from '../common/tenant/skip-tenant.decorator';
import { MyCourseList } from '../courses/course.response';
import { CoursesService } from '../courses/courses.service';
import { UserRole } from '../generated/prisma/client';
import { UserWorkspaceSummary } from '../workspaces/workspace.response';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { AssignmentsResponse } from '../assignments/assignment.response';
import { AssignmentsService } from '../assignments/assignments.service';

@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(
    private readonly workspacesService: WorkspacesService,
    private readonly assignmentsService: AssignmentsService,
    private readonly coursesService: CoursesService,
  ) {}

  @ApiErrors({ 401: [INVALID_TOKEN] })
  @ApiBearerAuth()
  @SkipTenant()
  @Get('workspaces')
  listWorkspaces(@CurrentUser() user: AuthenticatedUser): Promise<UserWorkspaceSummary[]> {
    return this.workspacesService.listForUser(user.id);
  }

  @ApiWorkspace()
  @Get('assignments')
  listAssignments(@CurrentUser() user: AuthenticatedUser): Promise<AssignmentsResponse[]> {
    return this.assignmentsService.listForUser(user.id);
  }

  @ApiWorkspace({ 403: ['Eres admin del workspace'] })
  @Get('courses')
  listCourses(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
  ): Promise<MyCourseList> {
    return this.coursesService.listForMember(user.id, role);
  }
}
