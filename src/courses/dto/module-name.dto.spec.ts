import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ModuleNameDto } from './module-name.dto';

describe('ModuleNameDto', () => {
  const validate = (plain: object) => {
    const dto = plainToInstance(ModuleNameDto, plain);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };
  const invalidProperties = (plain: object) =>
    validate(plain).errors.map(({ property }) => property);

  it('acepta un nombre y le quita los espacios de los extremos', () => {
    const { dto, errors } = validate({ name: '  Módulo 1: Modelo relacional  ' });

    expect(errors).toHaveLength(0);
    expect(dto.name).toBe('Módulo 1: Modelo relacional');
  });

  it('acepta 200 caracteres', () => {
    expect(validate({ name: 'a'.repeat(200) }).errors).toHaveLength(0);
  });

  it.each(['', '   ', 'a'.repeat(201), 42, null])('rechaza %p', (name) => {
    expect(invalidProperties({ name })).toEqual(['name']);
  });

  it('exige name', () => {
    expect(invalidProperties({})).toEqual(['name']);
  });

  it('rechaza el campo file: el archivo se sube aparte', () => {
    expect(invalidProperties({ name: 'Módulo', file: {} })).toEqual(['file']);
  });
});
