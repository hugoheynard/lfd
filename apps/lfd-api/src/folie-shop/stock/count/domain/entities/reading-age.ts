import type { ShelfBook } from "../../../shelf/domain/shelf-book.js";
import { InvalidReadingAgeError } from "../errors/count-errors.js";
import type { CountLine } from "./count-state.js";

/** Au-delà d'une semaine, une lecture ne dit plus rien de l'étagère. */
export const READING_AGE_MAX_SECONDS = 604_800;

/** L'ancienneté est un nombre entier de secondes : la lecture est plus vieille d'une fraction. */
const TRUNCATED_SECOND = 1;
const SECOND_MS = 1_000;

/**
 * L'instant d'une lecture faite sans réseau (`plan-stock.md`, § 6) : celui de
 * sa réception, moins son ancienneté. Le poste dit une **durée**, jamais une
 * heure : son horloge peut être fausse. Arrondi vers le passé, pour ne jamais
 * rater un mouvement de la même seconde.
 *
 * @throws {InvalidReadingAgeError}
 */
export function readingInstant(receivedAt: Date, ageSeconds: number): Date {
  if (!Number.isInteger(ageSeconds) || ageSeconds < 0 || ageSeconds > READING_AGE_MAX_SECONDS) {
    throw new InvalidReadingAgeError(READING_AGE_MAX_SECONDS);
  }
  return new Date(receivedAt.getTime() - (ageSeconds + TRUNCATED_SECOND) * SECOND_MS);
}

/**
 * Une ligne qu'on vient de compter avec une lecture ancienne. Si l'étagère a
 * bougé depuis cette lecture, le compté d'hier et le solde d'aujourd'hui ne se
 * comparent pas : la ligne se recompte, et dit pourquoi.
 *
 * @param ageSeconds `undefined` : le poste ne dit rien, la lecture vaut sa réception.
 */
export function asRead(
  line: CountLine,
  ageSeconds: number | undefined,
  { book, at }: { readonly book: ShelfBook; readonly at: Date },
): CountLine {
  if (ageSeconds === undefined) {
    return line;
  }
  const readAt = readingInstant(at, ageSeconds);
  return book.movedSince(line.binId, line.sku, readAt)
    ? { ...line, countedAt: readAt, moved: true, recountReason: "moved_since_reading" }
    : { ...line, countedAt: readAt };
}
