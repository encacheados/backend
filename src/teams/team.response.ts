import { ApiProperty } from '@nestjs/swagger';
import { UserStatus } from '../generated/prisma/client';

export class TeamComplianceResponse {
  teamId!: string;
  teamName!: string;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'Porcentaje de asignaciones vencidas completadas a tiempo; null si no hay ninguna',
  })
  compliancePercentage!: number | null;
}

export class TeamCreationResponse {
  id!: string;
  name!: string;

  @ApiProperty({ description: 'Ids de los miembros agregados' })
  members!: string[];
}

export class TeamMember {
  id!: string;
  name!: string;

  @ApiProperty({ enum: UserStatus })
  status!: UserStatus;
}

export class TeamWithMembers {
  id!: string;
  name!: string;
  members!: TeamMember[];
}

export class TeamList {
  teams!: TeamWithMembers[];
}
