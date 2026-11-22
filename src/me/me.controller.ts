import { Body, Controller, Get, HttpCode, HttpStatus, Patch } from '@nestjs/common';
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
import { ChangePasswordDto } from '../users/dto/change-password.dto';
import { UpdateUserDto } from '../users/dto/update-user.dto';
import { UserResponse } from '../users/user.response';
import { UsersService } from '../users/users.service';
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
    private readonly usersService: UsersService,
  ) {}

  @ApiErrors({
    400: [
      'El body está vacío o algún campo no cumple sus reglas',
      'Se envió rut, password u otro campo extra',
    ],
    401: [INVALID_TOKEN],
    409: ['Otra cuenta ya usa ese email'],
  })
  @ApiBearerAuth()
  @SkipTenant()
  @Patch()
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponse> {
    return this.usersService.update(user.id, dto);
  }

  @ApiErrors({
    400: [
      'La contraseña actual no es correcta',
      'currentPassword falta o newPassword no tiene entre 8 y 72 caracteres',
    ],
    401: [INVALID_TOKEN],
  })
  @ApiBearerAuth()
  @SkipTenant()
  @Patch('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    return this.usersService.changePassword(user.id, dto);
  }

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
