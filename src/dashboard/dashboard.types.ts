export interface DeadlineRange {
  start: Date;
  end: Date;
}

export interface TeamCourseDue {
  dueAt: Date;
  team: { id: string; name: string; members: { userId: string }[] };
  courseVersion: { course: { id: string; title: string } };
}
