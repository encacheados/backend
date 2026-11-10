import {
  Body,
  Controller,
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
import { ApiWorkspace } from '../common/swagger/api-workspace.decorator';
import { CurrentRole } from '../common/tenant/current-role.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { UserRole } from '../generated/prisma/client';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CourseEditorGuard } from './course-editor.guard';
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

@ApiTags('courses')
@ApiWorkspace()
@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  @UseGuards(WorkspaceAdminGuard)
  list(@Query() query: ListCoursesQueryDto): Promise<CourseList> {
    return this.coursesService.list(query);
  }

  @Post()
  @UseGuards(WorkspaceAdminGuard)
  create(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCourseDto,
  ): Promise<CourseResponse> {
    return this.coursesService.create(workspaceId, user.id, dto);
  }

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

  @Get(':courseId')
  getCourse(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<CourseDetail> {
    return this.coursesService.getCourse(courseId, user.id, role);
  }

  @Get(':courseId/evaluation')
  getEvaluation(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<CourseEvaluation> {
    return this.coursesService.getEvaluation(courseId, user.id, role);
  }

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
