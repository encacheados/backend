export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 10;

export interface ReadinessInput {
  hasInstructor: boolean;
  modules: { name: string; hasFile: boolean }[];
  // Ordenadas por position: el número del mensaje es el que ve el instructor en la lista.
  questions: { optionCount: number; correctCount: number }[];
}

export interface Readiness {
  ready: boolean;
  missing: string[];
}

export function checkReadiness({ hasInstructor, modules, questions }: ReadinessInput): Readiness {
  const missing: string[] = [];

  if (!hasInstructor) {
    missing.push('El curso no tiene instructor asignado');
  }

  if (modules.length === 0) {
    missing.push('Agrega al menos un módulo');
  }
  for (const { name, hasFile } of modules) {
    if (!hasFile) missing.push(`El módulo "${name}" no tiene archivo`);
  }

  if (questions.length === 0) {
    missing.push('Agrega al menos una pregunta');
  }
  questions.forEach(({ optionCount, correctCount }, index) => {
    if (optionCount < MIN_OPTIONS || correctCount !== 1) {
      missing.push(`La pregunta ${index + 1} necesita al menos ${MIN_OPTIONS} opciones y una correcta`);
    }
  });

  return { ready: missing.length === 0, missing };
}
