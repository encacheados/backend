import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiOkResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ApiErrors, INVALID_TOKEN } from '../common/swagger/api-errors.decorator';
import { ApiWorkspace } from '../common/swagger/api-workspace.decorator';
import { CurrentRole } from '../common/tenant/current-role.decorator';
import { SkipTenant } from '../common/tenant/skip-tenant.decorator';
import { CollaboratorCourseGroups } from '../collaborator-courses/collaborator-course.response';
import { MyCourseList } from '../courses/course.response';
import { CoursesService } from '../courses/courses.service';
import { UserRole } from '../generated/prisma/client';
import { UserWorkspaceSummary } from '../workspaces/workspace.response';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { AssignmentsResponse } from '../assignments/assignment.response';
import { MemberAssignmentsService } from '../assignments/member-assignments.service';
import { MeMetricsResponse } from '../progress/me-metrics.response';
import { MeMetricsService } from '../progress/me-metrics.service';

@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(
    private readonly workspacesService: WorkspacesService,
    private readonly memberAssignments: MemberAssignmentsService,
    private readonly coursesService: CoursesService,
    private readonly meMetrics: MeMetricsService,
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
    return this.memberAssignments.listForUser(user.id);
  }

  @ApiWorkspace()
  @Get('metrics')
  getMetrics(@CurrentUser() user: AuthenticatedUser): Promise<MeMetricsResponse> {
    return this.meMetrics.summarizeForUser(user.id);
  }

  @ApiWorkspace({ 403: ['Eres admin del workspace'] })
  @ApiExtraModels(MyCourseList, CollaboratorCourseGroups)
  @ApiOkResponse({
    description:
      'Instructor: los cursos que dicta. Colaborador: sus cursos por equipo, agrupados por estado.',
    schema: {
      oneOf: [
        { $ref: getSchemaPath(MyCourseList) },
        { $ref: getSchemaPath(CollaboratorCourseGroups) },
      ],
    },
  })
  @Get('courses')
  listCourses(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
  ): Promise<MyCourseList | CollaboratorCourseGroups> {
    return this.coursesService.listForMember(user.id, role);
  }
}
