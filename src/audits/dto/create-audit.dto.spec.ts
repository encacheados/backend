import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateAuditDto, MAX_TEAMS_PER_AUDIT } from './create-audit.dto';

describe('CreateAuditDto', () => {
  const auditorId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const teamId = '6f1c2a4e-1b2c-4d5e-8f90-123456789abc';

  const validate = (body: object) => {
    const dto = plainToInstance(CreateAuditDto, body);
    const errors = validateSync(dto, { whitelist: true, forbidNonWhitelisted: true });
    return errors.map(({ property }) => property);
  };

  it('acepta un auditor, un curso y equipos sin repetir', () => {
    expect(validate({ auditorId, courseId, teamIds: [teamId] })).toEqual([]);
  });

  it.each([
    ['vacía', []],
    ['con repetidos', [teamId, teamId]],
    ['con ids inválidos', ['no-es-uuid']],
    ['que no es lista', teamId],
    ['demasiado larga', Array.from({ length: MAX_TEAMS_PER_AUDIT + 1 }, () => teamId)],
  ])('rechaza una lista de equipos %s', (_label, teamIds) => {
    expect(validate({ auditorId, courseId, teamIds })).toEqual(['teamIds']);
  });

  it('rechaza auditorId y courseId que no son UUID', () => {
    expect(validate({ auditorId: 'x', courseId: 'y', teamIds: [teamId] })).toEqual([
      'auditorId',
      'courseId',
    ]);
  });
});
