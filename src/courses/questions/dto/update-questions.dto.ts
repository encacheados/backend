import { Type } from 'class-transformer';
import { ArrayMinSize, ArrayUnique, IsArray, IsUUID, ValidateNested } from 'class-validator';
import { CreateQuestionDto } from './create-question.dto';

export class UpdateQuestionDto extends CreateQuestionDto {
  @IsUUID()
  id!: string;
}

export class UpdateQuestionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((question: UpdateQuestionDto) => question?.id, {
    message: 'questions no puede repetir el id de una pregunta',
  })
  @ValidateNested({ each: true })
  @Type(() => UpdateQuestionDto)
  questions!: UpdateQuestionDto[];
}
