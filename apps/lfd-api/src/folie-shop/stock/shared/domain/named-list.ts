const NAMED_MAX = 5;

/** Les premiers d'une liste, entre guillemets, et combien il en reste : pour un refus lisible. */
export function namedList(values: readonly string[]): string {
  const shown = values.slice(0, NAMED_MAX).map((value) => `« ${value} »`);
  const left = values.length - shown.length;
  return left > 0 ? `${shown.join(", ")} et ${String(left)} de plus` : shown.join(", ");
}
