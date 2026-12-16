import { formatCents } from '@lfd/b2b-ui/order';
import { centsFromMillicents } from '@lfd/money';

/** Des millicentimes d'euro écrits en texte par l'API → « 12,50 € ». */
export function eurosLabel(millicents: string): string {
  return formatCents(centsFromMillicents(Number(millicents)));
}
