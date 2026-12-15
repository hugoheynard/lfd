import type { FolieShopIncomingSourceView } from '@lfd/backoffice-contracts';

const DAY_LABEL = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Un jour `AAAA-MM-JJ` en toutes lettres : c'est un jour, pas un instant, il ne se décale pas. */
export function expectedDayLabel(day: string): string {
  return DAY_LABEL.format(new Date(`${day}T00:00:00Z`));
}

/** Passé le jour attendu, l'arrivée est en retard ; le jour même, pas encore. */
export function isLate(expectedOn: string, today: string): boolean {
  return expectedOn < today;
}

/** D'où viennent les pièces, dans les mots de l'équipe. */
export function sourceLabel({ kind, reference }: FolieShopIncomingSourceView): string {
  switch (kind) {
    case 'shipment':
      return `Conteneur ${reference}`;
    case 'order':
      return `Commande ${reference}, pas encore expédiée`;
    case 'transfer':
      return `Transfert ${reference}`;
  }
}
