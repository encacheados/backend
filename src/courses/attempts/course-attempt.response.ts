import { ApiProperty } from '@nestjs/swagger';

export class AttemptResponse {
  @ApiProperty({ type: 'integer' })
  attemptNumber!: number;

  score!: number;
  passed!: boolean;
  passingScore!: number;

  @ApiProperty({ type: 'integer', nullable: true, description: 'null si no hay límite de intentos' })
  attemptsLeft!: number | null;
}
