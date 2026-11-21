export function calculateProgressPercentage(completedModules: number, totalModules: number): number {
  if (totalModules === 0) return 0;
  return Math.round((completedModules / totalModules) * 100);
}
