import { ReadinessInput, checkReadiness } from './course-readiness';

describe('checkReadiness', () => {
  const complete: ReadinessInput = {
    hasInstructor: true,
    modules: [
      { name: 'Introducción', hasFile: true },
      { name: 'Normativa', hasFile: true },
    ],
    questions: [
      { optionCount: 3, correctCount: 1 },
      { optionCount: 2, correctCount: 1 },
    ],
  };

  it('un curso completo está listo', () => {
    expect(checkReadiness(complete)).toEqual({ ready: true, missing: [] });
  });

  it.each<[string, Partial<ReadinessInput>, string]>([
    ['sin instructor', { hasInstructor: false }, 'El curso no tiene instructor asignado'],
    ['sin módulos', { modules: [] }, 'Agrega al menos un módulo'],
    [
      'un módulo sin archivo',
      { modules: [{ name: 'Introducción', hasFile: true }, { name: 'Normativa', hasFile: false }] },
      'El módulo "Normativa" no tiene archivo',
    ],
    ['sin preguntas', { questions: [] }, 'Agrega al menos una pregunta'],
    [
      'una pregunta con una sola opción',
      { questions: [{ optionCount: 3, correctCount: 1 }, { optionCount: 1, correctCount: 1 }] },
      'La pregunta 2 necesita al menos 2 opciones y una correcta',
    ],
    [
      'una pregunta sin opción correcta',
      { questions: [{ optionCount: 3, correctCount: 0 }] },
      'La pregunta 1 necesita al menos 2 opciones y una correcta',
    ],
  ])('no está listo %s', (_case, change, message) => {
    expect(checkReadiness({ ...complete, ...change })).toEqual({ ready: false, missing: [message] });
  });

  it('junta todos los faltantes en orden', () => {
    const result = checkReadiness({
      hasInstructor: false,
      modules: [
        { name: 'A', hasFile: false },
        { name: 'B', hasFile: false },
      ],
      questions: [],
    });

    expect(result).toEqual({
      ready: false,
      missing: [
        'El curso no tiene instructor asignado',
        'El módulo "A" no tiene archivo',
        'El módulo "B" no tiene archivo',
        'Agrega al menos una pregunta',
      ],
    });
  });

  it('un curso vacío pide módulos y preguntas', () => {
    expect(checkReadiness({ hasInstructor: true, modules: [], questions: [] }).missing).toEqual([
      'Agrega al menos un módulo',
      'Agrega al menos una pregunta',
    ]);
  });
});
