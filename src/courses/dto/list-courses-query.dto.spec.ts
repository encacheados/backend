import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListCoursesQueryDto } from './list-courses-query.dto';

describe('ListCoursesQueryDto', () => {
  const validate = (query: object) => {
    const dto = plainToInstance(ListCoursesQueryDto, query);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };

  it('usa la paginación por defecto y no filtra si no vienen filtros en la query', () => {
    const { dto, errors } = validate({});

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject({ skip: 0, take: 20 });
    expect(dto.status).toBeUndefined();
    expect(dto.hasInstructor).toBeUndefined();
  });

  it.each(['draft', 'published', 'retired'])('acepta el estado %s', (status) => {
    const { dto, errors } = validate({ status });

    expect(errors).toHaveLength(0);
    expect(dto.status).toBe(status);
  });

  it.each(['active', 'PUBLISHED', '', 'draft,published'])('rechaza el estado "%s"', (status) => {
    const { errors } = validate({ status });

    expect(errors.map(({ property }) => property)).toEqual(['status']);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('convierte hasInstructor "%s" al booleano correspondiente', (hasInstructor, expected) => {
    const { dto, errors } = validate({ hasInstructor });

    expect(errors).toHaveLength(0);
    expect(dto.hasInstructor).toBe(expected);
  });

  it.each(['1', 'TRUE', '', 'constructor'])('rechaza hasInstructor "%s"', (hasInstructor) => {
    const { errors } = validate({ hasInstructor });

    expect(errors.map(({ property }) => property)).toEqual(['hasInstructor']);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('convierte auditEligible "%s" al booleano correspondiente', (auditEligible, expected) => {
    const { dto, errors } = validate({ auditEligible });

    expect(errors).toHaveLength(0);
    expect(dto.auditEligible).toBe(expected);
  });

  it('rechaza auditEligible que no es booleano', () => {
    const { errors } = validate({ auditEligible: 'si' });

    expect(errors.map(({ property }) => property)).toEqual(['auditEligible']);
  });

  it('rechaza una paginación fuera de rango', () => {
    const { errors } = validate({ skip: '-1', take: '101' });

    expect(errors.map(({ property }) => property).sort()).toEqual(['skip', 'take']);
  });
});
