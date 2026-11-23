import { ApiProperty } from '@nestjs/swagger';

export class CourseStateResponse {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Índice del primer módulo sin completar; igual al total de módulos si están todos completos',
  })
  currentModuleIndex!: number;

  @ApiProperty({ type: 'integer', nullable: true, minimum: 0, description: 'null si no hay límite de intentos' })
  attemptsLeft!: number | null;
}
