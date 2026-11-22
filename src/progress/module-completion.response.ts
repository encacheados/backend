import { ApiProperty } from '@nestjs/swagger';

export class ModuleCompletionResponse {
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 100 })
  progressPercentage!: number;

  @ApiProperty({ description: 'El curso quedó completado, en esta llamada o antes' })
  courseCompleted!: boolean;
}
