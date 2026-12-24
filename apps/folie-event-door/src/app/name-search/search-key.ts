import type { FolieEventDoorTicketView } from '@lfd/folie-event-contracts';

/** Ce qui se compare : sans accent ni majuscule, pour qu'« Helene » trouve « Hélène ». */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** Chaque mot cherché se trouve dans un nom du billet, ou le code entier. */
export function matches(
  { code, holderName, attendeeName }: FolieEventDoorTicketView,
  key: string,
): boolean {
  const names = searchKey(`${holderName} ${attendeeName ?? ''}`);
  return searchKey(code) === key || key.split(/\s+/u).every((word) => names.includes(word));
}
