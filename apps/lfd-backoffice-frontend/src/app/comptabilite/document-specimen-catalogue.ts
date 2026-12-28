import type { FoldChoiceOption } from 'fold-ng';

/** Les exemplaires que le serveur sait rendre — le nom de la route, sans `.pdf`. */
export type SpecimenKey =
  | 'order-sheet-pro'
  | 'order-sheet-public'
  | 'atelier-sheet'
  | 'round-paper'
  | 'rounds-dossier'
  | 'retail-receipt'
  | 'invoice'
  | 'invoice-bank-transfer'
  | 'period-quote'
  | 'manual-quote'
  | 'sepa-mandate-b2b'
  | 'sepa-mandate-core'
  | 'order-summary'
  | 'in-house-recap'
  | 'allergen-matrix'
  | 'production-count'
  | 'day-dossier'
  | 'day-dossier-provisional'
  | 'production-simulation'
  | 'delivery-note-carrier'
  | 'delivery-note-client-pro'
  | 'delivery-note-in-house'
  | 'bag-label'
  | 'bin-label'
  | 'event-purchase-order';

/** Le nom de chaque exemplaire. Un `Record` : une clé ajoutée sans nom ne compile pas. */
export const SPECIMEN_LABELS: Readonly<Record<SpecimenKey, string>> = {
  'order-sheet-pro': 'Confirmation de commande — pro',
  'order-sheet-public': 'Confirmation de commande — public',
  'atelier-sheet': "Fiche d'atelier",
  'round-paper': 'Feuille de tournée (livreur)',
  'rounds-dossier': 'Dossier des tournées du jour',
  'retail-receipt': 'Reçu — vente à un particulier',
  invoice: 'Facture Factur-X',
  'invoice-bank-transfer': 'Facture Factur-X — virement',
  'period-quote': 'Devis de période (organisme public)',
  'manual-quote': 'Devis libre',
  'sepa-mandate-b2b': 'Mandat SEPA interentreprises (B2B)',
  'sepa-mandate-core': 'Mandat SEPA CORE',
  'order-summary': 'Récapitulatif de commandes',
  'in-house-recap': 'Récapitulatif des BL — restaurant maison',
  'allergen-matrix': 'Matrice des allergènes',
  'production-count': 'Compte à produire',
  'day-dossier': 'Dossier du jour',
  'day-dossier-provisional': 'Dossier du jour — provisoire',
  'production-simulation': 'Simulation du catalogue',
  'delivery-note-carrier': 'Bon de livraison — transport',
  'delivery-note-client-pro': 'Bon de livraison — client pro',
  'delivery-note-in-house': 'Bon de livraison — commande interne',
  'bag-label': 'Étiquette de sac',
  'bin-label': 'Étiquette de bac',
  'event-purchase-order': 'Bon de commande — événement',
};

/** Un groupe de la planche : ce qu'un document dit de l'argent. */
export interface SpecimenGroup {
  readonly title: string;
  readonly options: readonly FoldChoiceOption[];
}

function group(title: string, keys: readonly SpecimenKey[]): SpecimenGroup {
  return { title, options: keys.map((key) => ({ key, label: SPECIMEN_LABELS[key] })) };
}

/**
 * **La planche, rangée par ce que le papier montre** : les bons qui portent
 * des prix, ceux qui n'en portent aucun (le fournil et le livreur ne lisent
 * jamais un montant — le bon de livraison de transport non plus, il voyage
 * avec la marchandise), les papiers du fournil pour la journée (compte à
 * produire, dossier du jour), le reçu d'un particulier, la facture, le devis de période d'un organisme
 * public, les deux mandats SEPA, le récapitulatif de
 * commandes d'une société, le récapitulatif des BL d'un restaurant maison
 * (sans montant), la matrice des allergènes du catalogue, et les
 * étiquettes A6 du colisage — sac et bac (2026-10-25). Il n'y
 * a pas de bon « bureau » : le bon que le staff ouvre est celui du client.
 */
export const SPECIMEN_GROUPS: readonly SpecimenGroup[] = [
  group('Bons chiffrés', ['order-sheet-pro', 'order-sheet-public', 'delivery-note-client-pro']),
  group('Reçus', ['retail-receipt']),
  group('Bons non chiffrés', [
    'atelier-sheet',
    'round-paper',
    'rounds-dossier',
    'delivery-note-carrier',
    'delivery-note-in-house',
    'event-purchase-order',
  ]),
  group('Fournil', [
    'production-count',
    'day-dossier',
    'day-dossier-provisional',
    'production-simulation',
  ]),
  group('Factures', ['invoice', 'invoice-bank-transfer']),
  group('Devis', ['period-quote', 'manual-quote']),
  group('Mandats', ['sepa-mandate-b2b', 'sepa-mandate-core']),
  group('Récapitulatifs', ['order-summary', 'in-house-recap']),
  group('Catalogue', ['allergen-matrix']),
  group('Étiquettes', ['bag-label', 'bin-label']),
];

/** Une clé reçue de `fold-choice-row` (une `string`) est-elle un exemplaire ? */
export function isSpecimenKey(key: string): key is SpecimenKey {
  return Object.hasOwn(SPECIMEN_LABELS, key);
}
