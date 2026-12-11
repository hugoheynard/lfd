import {
  MAX_DOSSIER_COPIES,
  type ProductionDossierCopyCounts,
  type ProductionDossierPart,
  type ProductionPrintOptionsView,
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

const ALL_PARTS: readonly ProductionDossierPart[] = DOSSIER_PART_LABELS.map(({ part }) => part);

/** Les parties que la journée peut imprimer, dans l'ordre du papier : sans fiche de fonction, pas sa partie. */
export function availableParts(hasFunctionSheets: boolean): readonly ProductionDossierPart[] {
  return hasFunctionSheets ? ALL_PARTS : ALL_PARTS.filter((part) => part !== 'functionSheets');
}

/**
 * Les parties réglées pour la maison, parmi celles que la journée peut
 * imprimer. Un serveur qui ne sert pas encore ce réglage les tire toutes.
 */
export function housePartsOf(
  options: Pick<ProductionPrintOptionsView, 'defaultParts' | 'functionSheets'>,
): readonly ProductionDossierPart[] {
  const house = options.defaultParts ?? ALL_PARTS;
  return availableParts(options.functionSheets.length > 0).filter((part) => house.includes(part));
}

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
