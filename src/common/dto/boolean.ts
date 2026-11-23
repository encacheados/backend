const BOOLEAN_VALUES: Record<string, boolean> = { true: true, false: false };

export const toBoolean = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? (BOOLEAN_VALUES[value] ?? value) : value;
