import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateCourseDto } from './update-course.dto';

describe('UpdateCourseDto', () => {
  const validate = (plain: object) => {
    const dto = plainToInstance(UpdateCourseDto, plain);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };
  const invalidProperties = (plain: object) =>
    validate(plain).errors.map(({ property }) => property);

  it('acepta un cuerpo vacío (el mínimo de un campo lo revisa el servicio)', () => {
    expect(validate({}).errors).toHaveLength(0);
  });

  it('acepta todos los campos de course.md', () => {
    const body = {
      name: 'Intro to Databases',
      description: 'Relational modeling, SQL and indexing.',
      maxAttempts: 3,
      passingScore: 40,
    };
    const { dto, errors } = validate(body);

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject(body);
  });

  it('rechaza title: el contrato usa name', () => {
    expect(invalidProperties({ title: 'Inducción' })).toEqual(['title']);
  });

  describe('name', () => {
    it('quita los espacios de los extremos', () => {
      expect(validate({ name: '  Inducción  ' }).dto.name).toBe('Inducción');
    });

    it.each(['', '   ', null, 42])('rechaza %p', (name) => {
      expect(invalidProperties({ name })).toEqual(['name']);
    });
  });

  describe('description', () => {
    it('acepta null para borrarla', () => {
      const { dto, errors } = validate({ description: null });

      expect(errors).toHaveLength(0);
      expect(dto.description).toBeNull();
    });

    it.each(['a'.repeat(2001), 42])('rechaza %p', (description) => {
      expect(invalidProperties({ description })).toEqual(['description']);
    });
  });

  describe('passingScore', () => {
    it.each([0, 100, 70.5])('acepta %d', (passingScore) => {
      expect(validate({ passingScore }).errors).toHaveLength(0);
    });

    it.each([-1, 100.01, 70.123, '70', null])('rechaza %p', (passingScore) => {
      expect(invalidProperties({ passingScore })).toEqual(['passingScore']);
    });
  });

  describe('maxAttempts', () => {
    it('acepta null para quitar el límite', () => {
      const { dto, errors } = validate({ maxAttempts: null });

      expect(errors).toHaveLength(0);
      expect(dto.maxAttempts).toBeNull();
    });

    it('acepta 1', () => {
      expect(validate({ maxAttempts: 1 }).errors).toHaveLength(0);
    });

    it.each([0, -1, 1.5, '3'])('rechaza %p', (maxAttempts) => {
      expect(invalidProperties({ maxAttempts })).toEqual(['maxAttempts']);
    });
  });
});
