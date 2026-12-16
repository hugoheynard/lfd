import { addDays } from "@lfd/contracts";

const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/;
/** Un fournisseur d'Asie date déjà de demain quand il est encore aujourd'hui à Paris. */
const AHEAD_OF_PARIS_DAYS = 1;

/**
 * Le jour que porte une pièce reçue d'un fournisseur (une facture, un avoir) :
 * un jour du calendrier, `AAAA-MM-JJ`, qui n'est pas à venir.
 *
 * @param today le jour de Paris du geste.
 */
export function isIssuedDay(day: string, today: string): boolean {
  // Un jour du calendrier se relit à l'identique ; un 31 février glisserait en mars.
  return (
    DAY_SHAPE.test(day) && addDays(day, 0) === day && day <= addDays(today, AHEAD_OF_PARIS_DAYS)
  );
}
