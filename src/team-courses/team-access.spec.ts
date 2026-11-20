import {
  buildActiveMemberTeamWhere,
  buildEnablingTeamCoursesSelect,
  buildTeamAccessWhere,
} from './team-access';

describe('team-access', () => {
  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const activeMember = { members: { some: { userId, leftAt: null } } };

  it('filtra los equipos donde el usuario es miembro activo', () => {
    expect(buildActiveMemberTeamWhere(userId)).toEqual(activeMember);
  });

  it('exige que la versión esté asignada a uno de esos equipos', () => {
    expect(buildTeamAccessWhere(userId)).toEqual({
      teamCourses: { some: { team: activeMember } },
    });
  });

  it('selecciona el plazo y el equipo de cada curso de equipo que da acceso', () => {
    expect(buildEnablingTeamCoursesSelect(userId)).toEqual({
      teamCourses: {
        where: { team: activeMember },
        select: { dueAt: true, team: { select: { id: true, name: true } } },
        orderBy: { team: { name: 'asc' } },
      },
    });
  });
});
