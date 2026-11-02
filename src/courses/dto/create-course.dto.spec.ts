import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateCourseDto } from './create-course.dto';

describe('CreateCourseDto', () => {
  const body = { title: 'Inducción de seguridad', passingScore: 70 };

  const validate = (plain: object) => {
    const dto = plainToInstance(CreateCourseDto, plain);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };
  const invalidProperties = (plain: object) =>
    validate(plain).errors.map(({ property }) => property);

  it('acepta el título y el puntaje sin máximo de intentos', () => {
    const { dto, errors } = validate(body);

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject(body);
    expect(dto.maxAttempts).toBeUndefined();
  });

  it('quita los espacios de los extremos del título', () => {
    expect(validate({ ...body, title: '  Inducción  ' }).dto.title).toBe('Inducción');
  });

  it('rechaza un título vacío', () => {
    expect(invalidProperties({ ...body, title: '   ' })).toEqual(['title']);
  });

  describe('passingScore', () => {
    it.each([0, 100, 70.5, 99.99])('acepta %d', (passingScore) => {
      expect(validate({ ...body, passingScore }).errors).toHaveLength(0);
    });

    it('es obligatorio', () => {
      expect(invalidProperties({ title: body.title })).toEqual(['passingScore']);
    });

    it.each([-0.01, 100.01, 70.123, '70', null])('rechaza %p', (passingScore) => {
      expect(invalidProperties({ ...body, passingScore })).toEqual(['passingScore']);
    });
  });

  describe('description', () => {
    it('es opcional', () => {
      const { dto, errors } = validate(body);

      expect(errors).toHaveLength(0);
      expect(dto.description).toBeUndefined();
    });

    it('quita los espacios de los extremos', () => {
      const { dto, errors } = validate({ ...body, description: '  Normas de seguridad  ' });

      expect(errors).toHaveLength(0);
      expect(dto.description).toBe('Normas de seguridad');
    });

    it('acepta 2000 caracteres', () => {
      expect(validate({ ...body, description: 'a'.repeat(2000) }).errors).toHaveLength(0);
    });

    it.each(['a'.repeat(2001), 42])('rechaza %p', (description) => {
      expect(invalidProperties({ ...body, description })).toEqual(['description']);
    });
  });

  describe('maxAttempts', () => {
    it.each([1, 3])('acepta %d', (maxAttempts) => {
      const { dto, errors } = validate({ ...body, maxAttempts });

      expect(errors).toHaveLength(0);
      expect(dto.maxAttempts).toBe(maxAttempts);
    });

    it.each([0, -1, 1.5, '3'])('rechaza %p', (maxAttempts) => {
      expect(invalidProperties({ ...body, maxAttempts })).toEqual(['maxAttempts']);
    });
  });
});
