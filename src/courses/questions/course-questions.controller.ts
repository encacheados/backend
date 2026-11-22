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
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/current-user.decorator';
import { mergeCauses } from '../../common/swagger/api-errors.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../../common/swagger/api-workspace.decorator';
import { CurrentRole } from '../../common/tenant/current-role.decorator';
import { CurrentWorkspace } from '../../common/tenant/current-workspace.decorator';
import { UserRole } from '../../generated/prisma/client';
import { CourseEditorGuard } from '../access/course-editor.guard';
import { QuestionResponse } from './course-question.response';
import { CourseQuestionsService } from './course-questions.service';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionsDto } from './dto/update-questions.dto';
import { CONCURRENT_CHANGE, COURSE_READ_ERRORS, COURSE_WRITE_ERRORS } from '../access/course-api-errors';

@ApiTags('questions')
@ApiWorkspace()
@Controller('courses/:courseId/questions')
export class CourseQuestionsController {
  constructor(private readonly questionsService: CourseQuestionsService) {}

  @ApiWorkspaceErrors(COURSE_READ_ERRORS)
  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<QuestionResponse[]> {
    return this.questionsService.list(courseId, user.id, role);
  }

  @ApiWorkspaceErrors(
    mergeCauses(COURSE_WRITE_ERRORS, {
      400: [
        'Hay menos de 2 o más de 10 alternativas, o no hay exactamente una correcta',
        'Algún campo no cumple sus reglas',
      ],
      409: [CONCURRENT_CHANGE],
    }),
  )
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

  @ApiWorkspaceErrors(
    mergeCauses(COURSE_WRITE_ERRORS, {
      400: [
        'Una pregunta tiene menos de 2 o más de 10 alternativas, o no exactamente una correcta',
        'Un id de pregunta viene repetido o algún campo no cumple sus reglas',
      ],
      404: ['Alguna pregunta no existe o no es del borrador de este curso'],
      409: [CONCURRENT_CHANGE],
    }),
  )
  @Patch()
  @UseGuards(CourseEditorGuard)
  update(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: UpdateQuestionsDto,
  ): Promise<QuestionResponse[]> {
    return this.questionsService.update(workspaceId, user.id, courseId, dto);
  }

  @ApiWorkspaceErrors(
    mergeCauses(COURSE_WRITE_ERRORS, {
      404: ['La pregunta no existe o no es del borrador de este curso'],
    }),
  )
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
