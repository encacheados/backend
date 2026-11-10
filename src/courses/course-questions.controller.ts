import {
  Body,
  Controller,
  Delete,
  Get,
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
import { ApiWorkspace } from '../common/swagger/api-workspace.decorator';
import { CurrentRole } from '../common/tenant/current-role.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { UserRole } from '../generated/prisma/client';
import { CourseEditorGuard } from './course-editor.guard';
import { QuestionResponse } from './course-question.response';
import { CourseQuestionsService } from './course-questions.service';
import { CreateQuestionDto } from './dto/create-question.dto';

@ApiTags('questions')
@ApiWorkspace()
@Controller('courses/:courseId/questions')
export class CourseQuestionsController {
  constructor(private readonly questionsService: CourseQuestionsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<QuestionResponse[]> {
    return this.questionsService.list(courseId, user.id, role);
  }

  @Post()
  @UseGuards(CourseEditorGuard)
  create(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateQuestionDto,
  ): Promise<QuestionResponse> {
    return this.questionsService.create(workspaceId, user.id, courseId, dto);
  }

  @Delete(':questionId')
  @UseGuards(CourseEditorGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
  ): Promise<void> {
    return this.questionsService.remove(workspaceId, user.id, courseId, questionId);
  }
}
