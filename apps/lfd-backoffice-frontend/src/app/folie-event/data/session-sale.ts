import type { FolieEventEventStatus, FolieEventWeekSessionView } from '@lfd/backoffice-contracts';

type Session = Pick<
  FolieEventWeekSessionView,
  'startsAt' | 'endsAt' | 'taken' | 'capacity' | 'soldOut' | 'sellsAfterStart'
> & { readonly status: FolieEventEventStatus };

export function isOver({ endsAt }: Pick<Session, 'endsAt'>, now: number): boolean {
  return now >= Date.parse(endsAt);
}

/** Un brouillon qu'il est encore temps de mettre en ligne. */
export function isToPublish(session: Pick<Session, 'status' | 'endsAt'>, now: number): boolean {
  return session.status === 'draft' && !isOver(session, now);
}

/** Plus une place, ou déclaré complet par l'équipe. */
export function isFull({
  soldOut,
  taken,
  capacity,
}: Pick<Session, 'soldOut' | 'taken' | 'capacity'>): boolean {
  return soldOut || taken >= capacity;
}

/**
 * Jusqu'à quand le public prend un billet, dit sur la carte. `null` : rien à en dire — pas en
 * ligne, complet ou fini, ce que la carte dit autrement.
 */
export function saleLabel(session: Session, now: number): string | null {
  const { status, startsAt, sellsAfterStart } = session;
  if (status !== 'published' || isFull(session) || isOver(session, now)) {
    return null;
  }
  if (now >= Date.parse(startsAt)) {
    return sellsAfterStart ? 'En cours, billets encore en vente' : 'En cours, vente arrêtée';
  }
  return sellsAfterStart ? 'Billets jusqu’à la fin' : 'Billets jusqu’au début';
}
