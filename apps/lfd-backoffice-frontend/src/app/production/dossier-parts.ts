import {
  MAX_DOSSIER_COPIES,
  type ProductionDossierCopyCounts,
  type ProductionDossierPart,
} from '@lfd/backoffice-contracts';

/** Les parties du dossier, dans l'ordre du papier, et leur nom à l'écran. */
export const DOSSIER_PART_LABELS: readonly {
  readonly part: ProductionDossierPart;
  readonly label: string;
}[] = [
  { part: 'cover', label: 'Couverture' },
  { part: 'recap', label: 'Totaux par rayon' },
  { part: 'calendar', label: 'Calendriers' },
  { part: 'orders', label: 'Fiches de commande' },
  { part: 'deliveryNotes', label: 'BL' },
  { part: 'resupplies', label: 'Fiches de réassort' },
  { part: 'functionSheets', label: 'Fiches de fonction' },
  { part: 'crates', label: 'Récupération de contenant' },
];

/**
 * Les exemplaires d'un serveur qui ne sert pas encore le réglage de la
 * maison : un par partie, deux pour le BL — le papier d'avant ce réglage.
 */
export const FALLBACK_COPIES: ProductionDossierCopyCounts = {
  cover: 1,
  recap: 1,
  calendar: 1,
  orders: 1,
  deliveryNotes: 2,
  resupplies: 1,
  functionSheets: 1,
  crates: 1,
};

/** Un nombre d'exemplaires que le serveur admet : un entier de 1 au plafond. */
export function isCopyCount(value: number | null | undefined): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_DOSSIER_COPIES
  );
}
