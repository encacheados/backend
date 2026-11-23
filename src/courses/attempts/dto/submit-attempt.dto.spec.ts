import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { SubmitAttemptDto } from './submit-attempt.dto';

describe('SubmitAttemptDto', () => {
  const questionId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const otherQuestionId = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
  const optionId = '3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f';

  const validate = (plain: object) => {
    const dto = plainToInstance(SubmitAttemptDto, plain);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };
  const invalidProperties = (plain: object) =>
    validate(plain).errors.map(({ property }) => property);

  it('acepta una respuesta por pregunta', () => {
    const body = {
      answers: [
        { questionId, optionId },
        { questionId: otherQuestionId, optionId },
      ],
    };

    const { dto, errors } = validate(body);

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject(body);
  });

  it.each([[[]], ['x'], [undefined]])('rechaza answers = %p', (answers) => {
    expect(invalidProperties({ answers })).toEqual(['answers']);
  });

  it('rechaza dos respuestas para la misma pregunta', () => {
    const { errors } = validate({
      answers: [
        { questionId, optionId },
        { questionId, optionId: otherQuestionId },
      ],
    });

    expect(errors.map(({ property }) => property)).toEqual(['answers']);
    expect(errors[0].constraints).toEqual({
      arrayUnique: 'answers no puede responder dos veces la misma pregunta',
    });
  });

  it.each([
    ['sin questionId', { optionId }],
    ['sin optionId', { questionId }],
    ['con ids que no son uuid', { questionId: 'q-1', optionId: 'o-1' }],
    ['con campos extra', { questionId, optionId, isCorrect: true }],
  ])('rechaza una respuesta %s', (_case, answer) => {
    expect(invalidProperties({ answers: [answer] })).toEqual(['answers']);
  });
});
