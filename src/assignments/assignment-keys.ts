export function buildAssignmentKey(userId: string, courseId: string): string {
  return `${userId}|${courseId}`;
}
