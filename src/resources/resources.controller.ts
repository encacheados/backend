import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { CourseEditorGuard } from '../courses/access/course-editor.guard';
import { CreateResourceDto } from './dto/create-resource.dto';
import { FileResponse, UploadRequestResponse } from './resource.response';
import { ResourcesService } from './resources.service';
import { INVALID_ROUTE_ID, NOT_EDITOR } from '../courses/access/course-api-errors';

@ApiTags('resources')
@ApiWorkspace()
@UseGuards(CourseEditorGuard)
@Controller('courses/:courseId/modules/:moduleId/file')
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  @ApiWorkspaceErrors({
    400: [INVALID_ROUTE_ID, 'Algún campo falta o no cumple sus reglas'],
    403: [NOT_EDITOR],
    404: ['El curso o el módulo no existen en este workspace'],
    409: ['La versión del curso no está en borrador'],
    413: ['sizeBytes supera el máximo del tipo de archivo'],
    422: ['El tipo no está permitido o la extensión no calza con mimeType'],
  })
  @Post()
  requestUpload(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: CreateResourceDto,
  ): Promise<UploadRequestResponse> {
    return this.resourcesService.requestUpload({ workspaceId, courseId, moduleId }, user.id, dto);
  }

  @ApiWorkspaceErrors({
    400: [INVALID_ROUTE_ID],
    403: [NOT_EDITOR],
    404: ['El curso o el módulo no existen en este workspace'],
    409: [
      'No se pidió una subida y el módulo no tiene archivo',
      'El archivo todavía no se subió; se puede reintentar después del PUT',
    ],
    422: [
      'El archivo subido no calza con el tamaño o el tipo declarados; hay que pedir otra subida',
    ],
  })
  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  confirmUpload(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ): Promise<FileResponse> {
    return this.resourcesService.confirmUpload({ workspaceId, courseId, moduleId }, user.id);
  }
}
