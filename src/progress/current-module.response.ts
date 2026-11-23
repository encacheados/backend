import { ApiProperty } from '@nestjs/swagger';

export class CurrentModuleResponse {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Índice del primer módulo sin completar; igual al total de módulos si están todos completos',
  })
  currentModuleIndex!: number;
}
