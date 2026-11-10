import { ApiProperty } from '@nestjs/swagger';

export class FileResponse {
  name!: string;
  mimeType!: string;

  @ApiProperty({ type: 'integer', description: 'Tamaño en bytes' })
  size!: number;

  url!: string;
}

export class UploadUrlResponse {
  url!: string;

  @ApiProperty({ enum: ['PUT'] })
  method!: 'PUT';

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: 'Headers que se deben enviar en la subida',
  })
  headers!: Record<string, string>;

  expiresAt!: Date;
}

export class UploadRequestResponse {
  upload!: UploadUrlResponse;
}
