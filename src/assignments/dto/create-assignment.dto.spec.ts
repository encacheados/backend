import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateAssignmentDto } from './create-assignment.dto';

describe('CreateAssignmentDto', () => {
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const teamId = '2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d';
  const invalidProperties = (body: object) =>
    validateSync(plainToInstance(CreateAssignmentDto, { courseId, teamId, ...body })).map(
      ({ property }) => property,
    );

  it('acepta una asignación sin plazo', () => {
    expect(invalidProperties({})).toEqual([]);
  });

  it.each(['2026-12-01T12:00:00Z', '2026-12-01T09:00:00-03:00'])(
    'acepta el plazo %s con zona horaria',
    (dueAt) => {
      expect(invalidProperties({ dueAt })).toEqual([]);
    },
  );

  it.each(['2026-12-01', '2026-12-01T12:00:00', '2026-02-30T12:00:00Z', 'mañana', 123])(
    'rechaza el plazo %s',
    (dueAt) => {
      expect(invalidProperties({ dueAt })).toEqual(['dueAt']);
    },
  );

  it.each(['courseId', 'teamId'])('rechaza %s si no es un UUID', (property) => {
    expect(invalidProperties({ [property]: 'no-es-uuid' })).toEqual([property]);
  });

  it.each(['courseId', 'teamId'])('rechaza la falta de %s', (property) => {
    expect(invalidProperties({ [property]: undefined })).toEqual([property]);
  });
});
