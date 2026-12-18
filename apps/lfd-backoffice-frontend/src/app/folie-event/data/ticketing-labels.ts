import type { FolieEventOfferReason } from '@lfd/backoffice-contracts';

/** Les motifs d'un billet offert. */
export const OFFER_REASON_LABELS: Readonly<Record<FolieEventOfferReason, string>> = {
  artist: 'Artiste',
  press: 'Presse',
  partner: 'Partenaire',
  commercial: 'Commercial',
  other: 'Autre',
};

const OFFER_REASON_ORDER: readonly FolieEventOfferReason[] = [
  'artist',
  'press',
  'partner',
  'commercial',
  'other',
];

/** Les motifs, dans l'ordre du choix. */
export const OFFER_REASON_OPTIONS = OFFER_REASON_ORDER.map((value) => ({
  value,
  label: OFFER_REASON_LABELS[value],
}));
