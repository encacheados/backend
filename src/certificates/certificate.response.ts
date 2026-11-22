import { ApiProperty } from '@nestjs/swagger';

export class CertificateSummary {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  courseId!: string;

  @ApiProperty({ description: 'Título del curso al momento de emitir el certificado' })
  courseTitle!: string;

  issuedAt!: Date;

  @ApiProperty({ example: 'induccion-a-seguridad.pdf' })
  fileName!: string;
}

export class CertificateList {
  certificates!: CertificateSummary[];

  @ApiProperty({ type: 'integer' })
  total!: number;
}
