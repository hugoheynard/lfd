import type { TableSections } from "../../../shared/domain/table-layout.js";

/**
 * **Une table découpée pour plusieurs groupes.** Dans une partie, on est ensemble,
 * même si les numéros de place ne se suivent pas : les deux côtés d'une longue
 * table se font face. Fonctions pures.
 */

/** « A », « B »… : le nom d'une partie, à partir de 1. */
export function sectionName(sectionNumber: number): string {
  return String.fromCharCode("A".charCodeAt(0) + sectionNumber - 1);
}

/** Toutes ces places sont-elles dans une même partie ? */
export function shareSection(sections: TableSections, chosen: ReadonlySet<number>): boolean {
  return sections.some((seats) => [...chosen].every((seat) => seats.includes(seat)));
}

/**
 * `count` places libres, dans une seule partie si l'une d'elles suffit : la moins
 * grande, pour garder les autres aux groupes nombreux. Sinon, les plus libres
 * d'abord.
 */
export function pickSectionSeats(
  sections: TableSections,
  taken: ReadonlySet<number>,
  count: number,
): readonly number[] {
  const free = sections.map((seats) => seats.filter((seat) => !taken.has(seat)));
  const [fitting] = free
    .filter((seats) => seats.length >= count)
    .sort((a, b) => a.length - b.length);
  return (fitting ?? free.sort((a, b) => b.length - a.length).flat()).slice(0, count);
}

/** Tout ce qui est hors de cette partie compte comme pris. */
export function onlySection(
  sections: TableSections,
  sectionNumber: number,
  taken: ReadonlySet<number>,
): ReadonlySet<number> {
  const others = sections.filter((_, index) => index !== sectionNumber - 1);
  return new Set([...taken, ...others.flat()]);
}
