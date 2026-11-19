import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ADMIN_REQUIRED } from '../common/swagger/api-errors.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { AssignmentCreationResponse } from './assignment.response';
import { AssignmentsService } from './assignments.service';
import { CreateAssignmentDto } from './dto/create-assignment.dto';

@ApiTags('assignments')
@ApiWorkspace()
@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @ApiWorkspaceErrors({
    400: [
      'courseId o teamId faltan o no son UUID',
      'dueAt no es ISO 8601 con zona horaria o vence en menos de 24 horas',
      'Ningún miembro actual del equipo es colaborador activo',
      'El equipo ya tiene el curso y su plazo vence en menos de 24 horas',
    ],
    403: [ADMIN_REQUIRED],
    404: ['El curso o el equipo no existen en este workspace'],
    409: [
      'El curso no tiene una versión publicada',
      'El curso ya está asignado a todos los colaboradores del equipo',
      'Otra solicitud asignó el curso al equipo al mismo tiempo; basta con reintentar',
    ],
  })
  @Post()
  @UseGuards(WorkspaceAdminGuard)
  create(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAssignmentDto,
  ): Promise<AssignmentCreationResponse> {
    return this.assignmentsService.assignToTeam(workspaceId, user.id, dto);
  }
}
