const NAMED_MAX = 5;

/** « A, B, C » ; au-delà de cinq, « et 3 autres ». */
export function namedList(names: readonly string[]): string {
  const rest = names.length - NAMED_MAX;
  const shown = names.slice(0, NAMED_MAX).join(', ');
  return rest > 0 ? `${shown} et ${String(rest)} ${rest > 1 ? 'autres' : 'autre'}` : shown;
}
