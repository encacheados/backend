import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class OptionResponse {
  id!: string;
  content!: string;

  @ApiPropertyOptional({ description: 'Solo para quien puede editar el curso' })
  isCorrect?: boolean;
}

export class QuestionResponse {
  id!: string;
  courseId!: string;
  prompt!: string;

  @ApiProperty({ type: 'integer' })
  position!: number;

  options!: OptionResponse[];
}
