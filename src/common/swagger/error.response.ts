import { ApiProperty } from '@nestjs/swagger';

export class ErrorResponse {
  @ApiProperty({ type: 'integer' })
  statusCode!: number;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    description: 'Un mensaje, o uno por cada regla que falló en la validación del body o la query',
  })
  message!: string | string[];

  error!: string;
}
