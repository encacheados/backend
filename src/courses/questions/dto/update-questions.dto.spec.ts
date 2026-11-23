import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateQuestionsDto } from './update-questions.dto';

describe('UpdateQuestionsDto', () => {
  const option = (content: string, isCorrect = false) => ({ content, isCorrect });
  const question = (id: string) => ({
    id,
    prompt: '¿Cuál?',
    options: [option('A', true), option('B')],
  });
  const firstId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const secondId = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';

  const validate = (plain: object) => {
    const dto = plainToInstance(UpdateQuestionsDto, plain);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };
  const invalidProperties = (plain: object) =>
    validate(plain).errors.map(({ property }) => property);

  it('acepta varias preguntas completas', () => {
    const body = { questions: [question(firstId), question(secondId)] };

    const { dto, errors } = validate(body);

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject(body);
  });

  it('quita los espacios de los extremos como al crear', () => {
    const { dto } = validate({
      questions: [{ ...question(firstId), prompt: '  ¿Cuál?  ', options: [option(' A ', true), option('B')] }],
    });

    expect(dto.questions[0].prompt).toBe('¿Cuál?');
    expect(dto.questions[0].options[0].content).toBe('A');
  });

  it.each([[[]], ['x'], [undefined]])('rechaza questions = %p', (questions) => {
    expect(invalidProperties({ questions })).toEqual(['questions']);
  });

  it('rechaza ids repetidos', () => {
    const { errors } = validate({ questions: [question(firstId), question(firstId)] });

    expect(errors.map(({ property }) => property)).toEqual(['questions']);
    expect(errors[0].constraints).toEqual({
      arrayUnique: 'questions no puede repetir el id de una pregunta',
    });
  });

  it.each([
    ['sin id', { prompt: '¿Cuál?', options: [option('A', true), option('B')] }],
    ['con id que no es uuid', { ...question('q-1') }],
    ['sin prompt', { id: firstId, options: [option('A', true), option('B')] }],
    ['sin options', { id: firstId, prompt: '¿Cuál?' }],
    ['con dos correctas', { ...question(firstId), options: [option('A', true), option('B', true)] }],
    ['con campos extra', { ...question(firstId), position: 1 }],
  ])('rechaza una pregunta %s', (_case, invalid) => {
    expect(invalidProperties({ questions: [invalid] })).toEqual(['questions']);
  });
});
