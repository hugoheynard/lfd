import type { EventCursor } from "../domain/ports/event-search.js";

const CURSOR = /^(\d{1,15})?_(.+)$/u;

/** « 1798700400000_ev_1 » ; sans séance, « _ev_1 ». */
export function cursorText({ at, id }: EventCursor): string {
  return `${at === null ? "" : String(at.getTime())}_${id}`;
}

/** `null` : ce n'est pas un curseur que la liste a rendu. */
export function readCursor(text: string): EventCursor | null {
  const [, at, id] = CURSOR.exec(text) ?? [];
  if (id === undefined) {
    return null;
  }
  return { at: at === undefined ? null : new Date(Number(at)), id };
}
