import { DEFAULT_SEED_DATA_FILE, SeedDataError, loadSeedData, parseSeedData } from './seed-data';

type Json = Record<string, any>;

const published = () => ({
  status: 'published',
  modules: [{ title: 'Módulo 1' }, { title: 'Módulo 2' }],
  questions: [{ prompt: '¿?', options: [{ content: 'Sí', correct: true }, { content: 'No' }] }],
});

function validData(): Json {
  return {
    admins: [{ name: 'Ana', email: 'ana@example.com', rut: '15234567-4' }],
    users: [
      { name: 'Inés', email: 'ines@example.com', rut: '16345678-8' },
      { name: 'Juan', email: 'juan@example.com', rut: '17456789-1' },
      { name: 'Luz', email: 'luz@example.com', rut: '18100001-5' },
    ],
    organizations: [
      {
        name: 'Org',
        workspaces: [
          {
            name: 'WS',
            admins: [{ email: 'ana@example.com' }],
            members: [
              { email: 'ines@example.com', role: 'instructor' },
              { email: 'juan@example.com', role: 'collaborator' },
              { email: 'luz@example.com', role: 'collaborator', active: false },
            ],
            teams: [{ name: 'Equipo', members: ['juan@example.com'] }],
            courses: [
              {
                title: 'Curso',
                instructor: 'ines@example.com',
                versions: [published(), { status: 'draft', modules: [{ title: 'Nuevo', withFile: false }] }],
              },
            ],
            assignments: [
              {
                course: 'Curso',
                team: 'Equipo',
                assignedDaysAgo: 10,
                dueInDays: -2,
                progress: [{ email: 'juan@example.com', status: 'completed', completedDaysAgo: 3, scores: [50, 80] }],
              },
            ],
          },
        ],
      },
    ],
  };
}

const ws = (data: Json) => data.organizations[0].workspaces[0];

function problemsOf(mutate: (data: Json) => void): string[] {
  const data = validData();
  mutate(data);
  try {
    parseSeedData(data);
  } catch (error) {
    if (error instanceof SeedDataError) return error.problems;
    throw error;
  }
  return [];
}

describe('parseSeedData', () => {
  it('acepta un archivo válido y aplica los valores por defecto', () => {
    const data = parseSeedData(validData());
    const workspace = data.organizations[0].workspaces[0];

    expect(data.users).toHaveLength(3);
    expect(workspace.members[2]).toEqual({ email: 'luz@example.com', role: 'collaborator', active: false });
    expect(workspace.teams[0].formerMembers).toEqual([]);
    expect(workspace.teams[0].recentMembers).toEqual([]);
    expect(workspace.courses[0]).toMatchObject({ passingScore: 70, maxAttempts: undefined });
    expect(workspace.assignments[0]).toMatchObject({ version: 1, dueInDays: -2 });
    expect(workspace.assignments[0].progress[0]).toMatchObject({ completedModules: 2, scores: [50, 80] });
  });

  it('el contenido es opcional: sirve el formato antiguo de solo admins', () => {
    const data = validData();
    delete data.users;
    const { members, teams, courses, assignments, audits, ...rest } = ws(data);
    data.organizations[0].workspaces[0] = rest;

    expect(parseSeedData(data).organizations[0].workspaces[0]).toMatchObject({
      members: [],
      teams: [],
      courses: [],
      assignments: [],
      audits: [],
    });
  });

  it('el archivo prisma/seed-data.json es válido', () => {
    expect(() => loadSeedData(DEFAULT_SEED_DATA_FILE)).not.toThrow();
  });

  it('emails y RUTs no se repiten entre admins y usuarios', () => {
    expect(
      problemsOf((d) => d.users.push({ name: 'Otra', email: 'ana@example.com', rut: '15234567-4' })),
    ).toEqual(['users[3]: email repetido ana@example.com', 'users[3]: rut repetido 15234567-4']);
  });

  it('un miembro tiene que estar en users', () => {
    expect(problemsOf((d) => ws(d).members.push({ email: 'nadie@example.com', role: 'collaborator' }))).toContain(
      'organizations[0].workspaces[0].members[3]: nadie@example.com no está en la lista users',
    );
  });

  it('un equipo solo admite colaboradores activos', () => {
    const problems = problemsOf((d) => ws(d).teams[0].members.push('ines@example.com', 'luz@example.com'));

    expect(problems).toEqual([
      'organizations[0].workspaces[0].teams[0].members[1]: ines@example.com no es un colaborador activo del workspace',
      'organizations[0].workspaces[0].teams[0].members[2]: luz@example.com no es un colaborador activo del workspace',
    ]);
  });

  it('una versión publicada cumple los requisitos de publicar', () => {
    const problems = problemsOf((d) => {
      const course = ws(d).courses[0];
      delete course.instructor;
      course.versions[0].modules[0].withFile = false;
      course.versions[0].questions = [];
    });
    const path = 'organizations[0].workspaces[0].courses[0].versions[0]';

    expect(problems).toEqual(
      expect.arrayContaining([
        `${path}: una versión published necesita que el curso tenga instructor`,
        `${path}: una versión published necesita al menos una pregunta`,
        `${path}.modules[0]: solo un borrador puede tener módulos sin archivo`,
      ]),
    );
  });

  it('una pregunta necesita entre 2 y 10 opciones y una sola correcta', () => {
    const problems = problemsOf((d) => {
      ws(d).courses[0].versions[0].questions[0].options = [{ content: 'Única' }];
    });
    const path = 'organizations[0].workspaces[0].courses[0].versions[0].questions[0].options';

    expect(problems).toEqual([
      `${path}: debe tener entre 2 y 10 opciones`,
      `${path}: debe tener exactamente una opción correcta`,
    ]);
  });

  it('solo hay una versión publicada y una en borrador por curso', () => {
    expect(problemsOf((d) => ws(d).courses[0].versions.push(published()))).toContain(
      'organizations[0].workspaces[0].courses[0].versions: solo puede haber una versión published',
    );
  });

  it('no se asigna un borrador ni un curso o equipo inexistente', () => {
    expect(problemsOf((d) => (ws(d).assignments[0].version = 2))).toContain(
      'organizations[0].workspaces[0].assignments[0].version: no se puede asignar una versión en borrador',
    );
    expect(problemsOf((d) => (ws(d).assignments[0].team = 'Otro'))).toContain(
      'organizations[0].workspaces[0].assignments[0].team: no existe el equipo "Otro" en el workspace',
    );
  });

  it('el plazo no puede ser anterior a la fecha de asignación', () => {
    expect(problemsOf((d) => (ws(d).assignments[0].dueInDays = -11))).toEqual([
      'organizations[0].workspaces[0].assignments[0].dueInDays: debe estar entre -10 y 365',
    ]);
  });

  it('no asigna dos veces la misma versión al mismo equipo', () => {
    expect(problemsOf((d) => ws(d).assignments.push({ course: 'Curso', team: 'Equipo' }))).toContain(
      'organizations[0].workspaces[0].assignments[1]: el equipo "Equipo" ya tiene asignada la versión 1 de "Curso"',
    );
  });

  it('permite el mismo curso en dos equipos de una persona, con una sola asignación en el primero', () => {
    const addSecondTeam = (progress: Json[]) => (d: Json) => {
      ws(d).teams.push({ name: 'Otro', members: ['juan@example.com'] });
      ws(d).assignments.push({ course: 'Curso', team: 'Otro', progress });
    };

    expect(problemsOf(addSecondTeam([]))).toEqual([]);
    expect(problemsOf(addSecondTeam([{ email: 'juan@example.com', status: 'pending' }]))).toEqual([
      'organizations[0].workspaces[0].assignments[1]: juan@example.com ya recibió "Curso" por otro equipo; su progreso va en esa asignación',
    ]);
  });

  it('un miembro reciente no puede estar también en members', () => {
    expect(problemsOf((d) => (ws(d).teams[0].recentMembers = ['juan@example.com']))).toContain(
      'organizations[0].workspaces[0].teams[0].recentMembers: juan@example.com ya está en members',
    );
  });

  it('valida los intentos según el estado y la nota de aprobación', () => {
    const progress = (p: Json) => (d: Json) => (ws(d).assignments[0].progress = [{ email: 'juan@example.com', ...p }]);
    const path = 'organizations[0].workspaces[0].assignments[0].progress[0]';

    expect(problemsOf(progress({ status: 'completed', completedDaysAgo: 1, scores: [90, 95] }))).toEqual([
      `${path}.scores: solo el último intento de una asignación completada puede aprobar (70)`,
    ]);
    expect(problemsOf(progress({ status: 'in_progress', completedModules: 1, scores: [30] }))).toEqual([
      `${path}.scores: solo se rinde la evaluación tras completar todos los módulos`,
    ]);
    expect(problemsOf(progress({ status: 'expired' }))).toEqual([
      `${path}.status: expired solo aplica a versiones retiradas`,
    ]);
    expect(problemsOf(progress({ status: 'completed' }))).toEqual([
      `${path}.completedDaysAgo: debe ser un número entero`,
    ]);
  });

  it('un progreso solo puede ser de un miembro actual del equipo', () => {
    expect(
      problemsOf((d) => ws(d).assignments[0].progress.push({ email: 'ines@example.com', status: 'pending' })),
    ).toContain(
      'organizations[0].workspaces[0].assignments[0].progress[1]: ines@example.com no es miembro actual del equipo "Equipo"',
    );
  });

  describe('auditorías', () => {
    const withAuditor = (d: Json) => {
      d.users.push({ name: 'Olga', email: 'olga@example.com', rut: '18100023-6' });
      ws(d).members.push({ email: 'olga@example.com', role: 'auditor' });
    };
    const path = 'organizations[0].workspaces[0].audits[0]';

    it('acepta una auditoría de un curso asignado al equipo para un auditor activo', () => {
      const data = validData();
      withAuditor(data);
      ws(data).audits = [{ auditor: 'olga@example.com', course: 'Curso', team: 'Equipo' }];

      expect(parseSeedData(data).organizations[0].workspaces[0].audits).toEqual([
        { auditor: 'olga@example.com', course: 'Curso', team: 'Equipo' },
      ]);
    });

    it('el destinatario tiene que ser un auditor activo', () => {
      expect(
        problemsOf((d) => (ws(d).audits = [{ auditor: 'juan@example.com', course: 'Curso', team: 'Equipo' }])),
      ).toEqual([`${path}.auditor: juan@example.com no es un auditor activo del workspace`]);
    });

    it('el curso tiene que estar asignado al equipo', () => {
      expect(
        problemsOf((d) => {
          withAuditor(d);
          ws(d).audits = [{ auditor: 'olga@example.com', course: 'Otro', team: 'Equipo' }];
        }),
      ).toEqual([`${path}: "Otro" no está asignado al equipo "Equipo"`]);
    });
  });
});
