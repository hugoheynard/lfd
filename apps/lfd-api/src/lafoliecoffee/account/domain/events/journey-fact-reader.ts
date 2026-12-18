/**
 * Lecture d'une charge de fait du parcours : chaque champ rend sa valeur bien
 * formée, ou `null`. Le fait décide lui-même de ce qui est obligatoire.
 */
export function journeyPayload(payload: Readonly<Record<string, unknown>>) {
  return {
    text(key: string): string | null {
      const value = payload[key];
      return typeof value === "string" && value.length > 0 ? value : null;
    },
    /** `undefined` = champ absent ou mal formé ; `null` = absence dite par l'émetteur. */
    optionalText(key: string): string | null | undefined {
      const value = payload[key];
      if (value === null) {
        return null;
      }
      return typeof value === "string" && value.length > 0 ? value : undefined;
    },
    instant(key: string): Date | null {
      const value = payload[key];
      if (typeof value !== "string") {
        return null;
      }
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date;
    },
  };
}
