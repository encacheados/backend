import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DeadlinesQueryDto } from './deadlines-query.dto';

describe('DeadlinesQueryDto', () => {
  const from = '2026-11-01T00:00:00.000Z';
  const to = '2026-12-01T00:00:00.000Z';
  const invalidProperties = (query: object) =>
    validateSync(plainToInstance(DeadlinesQueryDto, { from, to, ...query })).map(
      ({ property }) => property,
    );

  it('acepta fechas en UTC', () => {
    expect(invalidProperties({})).toEqual([]);
  });

  it('acepta fechas con offset', () => {
    expect(invalidProperties({ from: '2026-11-01T00:00:00-03:00' })).toEqual([]);
  });

  it.each(['from', 'to'])('exige %s', (property) => {
    expect(invalidProperties({ [property]: undefined })).toEqual([property]);
  });

  it.each(['2026-11-01', '2026-11-01T00:00:00', '2026-02-30T00:00:00Z', 'ayer'])(
    'rechaza la fecha %s',
    (date) => {
      expect(invalidProperties({ from: date })).toEqual(['from']);
    },
  );
});
