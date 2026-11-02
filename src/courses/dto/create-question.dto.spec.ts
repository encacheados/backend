import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateQuestionDto } from './create-question.dto';

describe('CreateQuestionDto', () => {
  const option = (content: string, isCorrect = false) => ({ content, isCorrect });
  const body = {
    prompt: 'Which SQL clause filters grouped rows?',
    options: [option('WHERE'), option('HAVING', true), option('ORDER BY')],
  };

  const validate = (plain: object) => {
    const dto = plainToInstance(CreateQuestionDto, plain);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };
  const invalidProperties = (plain: object) =>
    validate(plain).errors.map(({ property }) => property);

  it('acepta el ejemplo de course.md', () => {
    const { dto, errors } = validate(body);

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject(body);
  });

  it('quita los espacios de los extremos del enunciado y de las opciones', () => {
    const { dto } = validate({
      prompt: '  ¿Pregunta?  ',
      options: [option('  Sí  ', true), option(' No ')],
    });

    expect(dto.prompt).toBe('¿Pregunta?');
    expect(dto.options.map(({ content }) => content)).toEqual(['Sí', 'No']);
  });

  it.each(['', '   ', 'a'.repeat(1001)])('rechaza el enunciado %p', (prompt) => {
    expect(invalidProperties({ ...body, prompt })).toEqual(['prompt']);
  });

  describe('options', () => {
    it('rechaza una sola opción', () => {
      expect(invalidProperties({ ...body, options: [option('Sí', true)] })).toEqual(['options']);
    });

    it('rechaza 11 opciones', () => {
      const options = [option('0', true), ...Array.from({ length: 10 }, (_, i) => option(`${i + 1}`))];

      expect(invalidProperties({ ...body, options })).toEqual(['options']);
    });

    it('acepta 10 opciones', () => {
      const options = [option('0', true), ...Array.from({ length: 9 }, (_, i) => option(`${i + 1}`))];

      expect(validate({ ...body, options }).errors).toHaveLength(0);
    });

    it.each([
      ['ninguna correcta', [option('A'), option('B')]],
      ['dos correctas', [option('A', true), option('B', true)]],
    ])('rechaza %s', (_case, options) => {
      const { errors } = validate({ ...body, options });

      expect(errors.map(({ property }) => property)).toEqual(['options']);
      expect(errors[0].constraints).toEqual({
        exactlyOneCorrect: 'options debe tener exactamente una opción correcta',
      });
    });

    it('rechaza una opción sin contenido o sin isCorrect booleano', () => {
      const options = [option('A', true), { content: '  ', isCorrect: 'false' }];

      expect(invalidProperties({ ...body, options })).toEqual(['options']);
    });

    it('rechaza campos extra dentro de una opción', () => {
      const options = [option('A', true), { ...option('B'), id: 'o_1' }];

      expect(invalidProperties({ ...body, options })).toEqual(['options']);
    });

    it('rechaza que no sea un arreglo', () => {
      expect(invalidProperties({ ...body, options: 'A,B' })).toEqual(['options']);
    });
  });
});
