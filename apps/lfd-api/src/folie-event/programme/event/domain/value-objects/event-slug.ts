import { InvalidEventSlugError } from "../errors/event-errors.js";

const SLUG_MAX_LENGTH = 80;
/** De la place pour un jour ou un numéro à la suite du titre. */
const TITLE_PART_MAX_LENGTH = 60;
const SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u;

/** L'adresse saisie à la main. @throws {InvalidEventSlugError} */
export function eventSlug(raw: string): string {
  const slug = raw.trim();
  if (slug.length > SLUG_MAX_LENGTH || !SLUG.test(slug)) {
    throw new InvalidEventSlugError(SLUG_MAX_LENGTH);
  }
  return slug;
}

/**
 * Les deux adresses proposées d'après le titre : la belle, et celle qui finit
 * par le numéro de l'événement, unique, quand la première est prise.
 */
export function proposedSlugs(
  title: string,
  number: string,
  day: string | null = null,
): readonly [string, string] {
  const words = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .slice(0, TITLE_PART_MAX_LENGTH)
    .replace(/^-+|-+$/gu, "");
  const unique = number.toLowerCase();
  if (words === "") {
    return [unique, unique];
  }
  return [day === null ? words : `${words}-${day}`, `${words}-${unique}`];
}
