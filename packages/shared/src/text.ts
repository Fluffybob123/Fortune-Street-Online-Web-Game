/** Counts Unicode code points after trimming leading and trailing whitespace. */
export function visibleLength(value: string): number {
  return Array.from(value.trim()).length;
}

export function trimmedVisible(value: string): string {
  return value.trim();
}
