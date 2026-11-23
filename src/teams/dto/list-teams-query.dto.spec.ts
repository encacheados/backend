import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListTeamsQueryDto } from './list-teams-query.dto';

describe('ListTeamsQueryDto', () => {
  const validate = (query: object) => {
    const dto = plainToInstance(ListTeamsQueryDto, query);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };

  it('no filtra por estado si no viene en la query', () => {
    const { dto, errors } = validate({});

    expect(errors).toHaveLength(0);
    expect(dto.status).toBeUndefined();
  });

  it.each(['active', 'inactive'])('acepta el estado %s', (status) => {
    const { dto, errors } = validate({ status });

    expect(errors).toHaveLength(0);
    expect(dto.status).toBe(status);
  });

  it.each(['deleted', 'ACTIVE', '', 'active,inactive'])('rechaza el estado "%s"', (status) => {
    const { errors } = validate({ status });

    expect(errors.map(({ property }) => property)).toEqual(['status']);
  });

  it('no filtra por asignaciones si no viene en la query', () => {
    const { dto } = validate({});

    expect(dto.hasAssignments).toBeUndefined();
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('convierte hasAssignments "%s" a %s', (hasAssignments, expected) => {
    const { dto, errors } = validate({ hasAssignments });

    expect(errors).toHaveLength(0);
    expect(dto.hasAssignments).toBe(expected);
  });

  it.each(['yes', '', 'TRUE', '1'])('rechaza hasAssignments "%s"', (hasAssignments) => {
    const { errors } = validate({ hasAssignments });

    expect(errors.map(({ property }) => property)).toEqual(['hasAssignments']);
  });

  it('rechaza el filtro active, que no forma parte de la query', () => {
    const { errors } = validate({ active: 'true' });

    expect(errors.map(({ property }) => property)).toEqual(['active']);
  });
});
