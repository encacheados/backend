import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ADMIN_REQUIRED, mergeCauses } from '../common/swagger/api-errors.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { CurrentRole } from '../common/tenant/current-role.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { UserRole } from '../generated/prisma/client';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CourseEditorGuard } from './access/course-editor.guard';
import {
  CourseDetail,
  CourseEvaluation,
  CourseInstructorResponse,
  CourseList,
  CourseResponse,
  PublishResponse,
} from './course.response';
import { CoursesService } from './courses.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { AddInstructorDto } from './dto/add-instructor.dto';
import { ListCoursesQueryDto } from './dto/list-courses-query.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { COURSE_READ_ERRORS, COURSE_WRITE_ERRORS, INVALID_ROUTE_ID } from './access/course-api-errors';

@ApiTags('courses')
@ApiWorkspace()
@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @ApiWorkspaceErrors({
    400: ['status, hasInstructor, skip o take no son válidos'],
    403: [ADMIN_REQUIRED],
  })
  @Get()
  @UseGuards(WorkspaceAdminGuard)
  list(@Query() query: ListCoursesQueryDto): Promise<CourseList> {
    return this.coursesService.list(query);
  }

  @ApiWorkspaceErrors({
    400: ['Algún campo falta o no cumple sus reglas'],
    403: [ADMIN_REQUIRED],
    409: ['Otro curso del workspace tiene el mismo título'],
  })
  @Post()
  @UseGuards(WorkspaceAdminGuard)
  create(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCourseDto,
  ): Promise<CourseResponse> {
    return this.coursesService.create(workspaceId, user.id, dto);
  }

  @ApiWorkspaceErrors({
    400: [INVALID_ROUTE_ID, 'instructorRut falta, no está en formato canónico o no es válido'],
    403: [ADMIN_REQUIRED, 'La persona del RUT no es instructor activo del workspace'],
    404: ['El curso no existe o ninguna cuenta tiene ese RUT'],
    409: ['El curso ya tiene instructor'],
  })
  @Post(':courseId/instructor')
  @UseGuards(WorkspaceAdminGuard)
  addInstructor(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() author: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: AddInstructorDto,
  ): Promise<CourseInstructorResponse> {
    return this.coursesService.addInstructor(author.id, workspaceId, courseId, dto.instructorRut);
  }

  @ApiWorkspaceErrors({
    400: [INVALID_ROUTE_ID],
    403: [ADMIN_REQUIRED],
    404: ['El curso no existe en este workspace'],
    409: ['El curso no tiene instructor'],
  })
  @Delete(':courseId/instructor')
  @UseGuards(WorkspaceAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeInstructor(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() author: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<void> {
    return this.coursesService.removeInstructor(author.id, workspaceId, courseId);
  }

  @ApiWorkspaceErrors(
    mergeCauses(COURSE_READ_ERRORS, { 404: ['El curso solo tiene versiones retiradas'] }),
  )
  @Get(':courseId')
  getCourse(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<CourseDetail> {
    return this.coursesService.getCourse(courseId, user.id, role);
  }

  @ApiWorkspaceErrors(COURSE_READ_ERRORS)
  @Get(':courseId/evaluation')
  getEvaluation(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<CourseEvaluation> {
    return this.coursesService.getEvaluation(courseId, user.id, role);
  }

  @ApiWorkspaceErrors(
    mergeCauses(COURSE_WRITE_ERRORS, {
      400: ['El body está vacío o algún campo no cumple sus reglas'],
      409: ['Otro curso del workspace tiene ese nombre'],
    }),
  )
  @Patch(':courseId')
  @UseGuards(CourseEditorGuard)
  updateCourse(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: UpdateCourseDto,
  ): Promise<CourseDetail> {
    return this.coursesService.updateCourse(workspaceId, user.id, courseId, dto);
  }

  @ApiWorkspaceErrors(
    mergeCauses(COURSE_WRITE_ERRORS, {
      422: ['Falta algún requisito para publicar; message es un arreglo con todo lo que falta'],
    }),
  )
  @Post(':courseId/publish')
  @UseGuards(CourseEditorGuard)
  @HttpCode(HttpStatus.OK)
  publish(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<PublishResponse> {
    return this.coursesService.publish(workspaceId, user.id, courseId);
  }
}
