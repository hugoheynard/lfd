import type { JournalFactType } from '@lfd/contracts/journal-facts';

/**
 * **Le nom français de chaque clé de charge** — ce que le détail sous une
 * phrase affiche à gauche de la valeur (D4 du plan
 * `documentation/journalisation/plan-phrases-du-journal.md`).
 *
 * Une table par NOM de clé, et non par type : `priceMillicents` se dit « Prix
 * HT » partout où il paraît. Les clés que plusieurs faits emploient dans deux
 * sens (`name`, `label`, `from`) portent le mot le plus général qui reste vrai
 * pour tous.
 *
 * 🔴 Tenue par le test de clôture (`__tests__/closure.spec.ts`) : une clé du
 * catalogue qu'une phrase ne dit pas et qui manque ici fait échouer la CI. Une
 * clé ajoutée au catalogue se nomme donc ici dans le même geste — sans quoi le
 * détail l'afficherait sous son nom technique.
 *
 * Les clés d'un `record` (un contexte de vente, une option de déclinaison)
 * sont des DONNÉES, pas des champs : elles s'affichent telles quelles et n'ont
 * rien à faire ici.
 */
export const KEY_LABELS: Readonly<Record<string, string>> = {
  checkedOn: 'Fiche Chorus vérifiée le',
  allowedIpCount: 'Adresses admises (0 : toutes)',
  commitmentRequired: 'Numéro d’engagement exigé',
  defaultServiceCode: 'Code service par défaut',
  serviceCodeRequired: 'Code service exigé',
  payerCompanyId: 'Payeur',
  serviceCode: 'Code service',
  commitmentNumber: 'Numéro d’engagement',
  commitmentTiming: 'Moment de l’engagement',
  commitmentEndsOn: 'Engagement valable jusqu’au',
  absorbed: 'Commandes absorbées',
  action: 'Action',
  activatedAt: 'Activé le',
  active: 'Actif',
  added: 'Ajoutés',
  address: 'Adresse',
  addressId: 'Adresse',
  after: 'Après',
  afterInscription: 'Annulée après l’arrêt du plan',
  alertAt: 'Heure d’alerte',
  aligned: 'Aligné sur le défaut',
  allergens: 'Allergènes',
  alt: 'Texte alternatif',
  // Lot C4 : le montant promis à l'annulation d'une payée (`order.cancelled`, `order.refund_issued`).
  announcedCents: 'Montant annoncé',
  announceFrom: 'Annonce',
  appellation: 'Appellation',
  appellationId: 'Appellation',
  appointmentId: 'Rendez-vous',
  articles: 'Articles',
  aspect: 'Section',
  at: 'Le',
  audience: 'Client visé',
  // Les remplacements du réglage global de livraison d'une zone (0b, 2026-11-05).
  audienceTerms: 'Frais par clientèle',
  b2b: 'Professionnels',
  b2c: 'Particuliers',
  backfilled: 'Reprise après coup',
  bankAccountId: 'RIB',
  baseUrl: 'Adresse du site',
  // La demande de modification d'une commande (plan de modification, M4).
  baseRevision: 'Révision demandée sur',
  batch: 'Lot de prélèvement',
  before: 'Avant',
  blast: 'Portée',
  bp: 'Taux',
  brand: 'Marque',
  businessName: 'Enseigne',
  bytes: 'Poids',
  cancelledBy: 'Annulée par',
  // Lot C6 : l'annulation par le client lui-même (`order.cancelled`).
  cancelledByCustomer: 'Annulée par le client',
  cancelledByKind: 'Annulée par',
  // Lot C1 des sous-comptes : le compte principal dont l'auteur est membre (`order.cancelled`).
  cancelledFromPrincipal: 'Du compte principal',
  candidates: 'Articles candidats',
  carbsG: 'Glucides',
  cartWithoutFamilyId: 'Sans article de la famille',
  category: 'Catégorie',
  categoryRules: 'Règles par famille',
  categoryId: 'Famille',
  cause: 'Cause',
  cents: 'Montant',
  changed: 'Modifiés',
  changes: 'Modifications',
  channel: 'Canal',
  channels: 'Canaux de vente',
  // Les articles au choix d'un groupe de formule (`bundle.*`, F2a, 2026-10-19).
  choices: 'Articles au choix',
  clientLegalName: 'Raison sociale du client',
  clientName: 'Nom du client',
  closeAt: 'Heure d’arrêt',
  closureCount: 'Fermetures datées',
  code: 'Code',
  codePostal: 'Code postal',
  company: 'Client',
  companyId: 'Client',
  conditions: 'Conditions',
  configured: 'Configuré',
  contact: 'Contact',
  contactId: 'Contact',
  contentType: 'Type de fichier',
  context: 'Contexte de vente',
  contexts: 'Contextes de vente',
  contractNumber: 'Numéro de contrat',
  count: 'Nombre',
  counterSetupMinutes: 'Mise en place au comptoir',
  currency: 'Devise',
  date: 'Jour',
  days: 'Jours',
  daysBefore: 'Jours avant',
  debtorReference: 'Référence du débiteur',
  // La restriction de la réception, versée dans l'opération à sa migration au
  // commerce (`catalog_operation.restriction_carried_over`, lot 3).
  decidedAt: 'Restreinte le',
  decidedBy: 'Restreinte par',
  declared: 'Fiche réglementaire',
  // Le départ incomplet décidé (`order.shortfall_decided`, plan E6c2, § 5).
  departing: 'Ce qui part',
  // Le manque signalé au colisage (`documentation/commandes/reliquat/reliquat.md`, § 7).
  due: 'Dû',
  packed: 'Au bac',
  rank: 'Envoi',
  reportedAt: 'Signalé le',
  deliveryAddress: 'Adresse de livraison',
  deliveryAddressId: 'Adresse de livraison',
  deliveryColorB2b: 'Couleur de la livraison pro',
  deliveryColorB2c: 'Couleur de la livraison particulier',
  deliveryId: 'Arrivée du référentiel',
  deliveryMarginMinutes: 'Marge de livraison',
  description: 'Description',
  descriptionLong: 'Description longue',
  descriptionShort: 'Description courte',
  discount: 'Réduction',
  discountAudiences: 'Clientèles de la réduction',
  discounts: 'Remises par clientèle',
  deliveryDeparture: 'Livraison',
  effect: 'Effet',
  eatIn: 'Sur place',
  email: 'Adresse e-mail',
  en: 'Anglais',
  endDate: 'Fin',
  endsOn: 'Dernier jour',
  energyKcal: 'Énergie',
  excluded: 'Articles écartés',
  excludedSkus: 'Articles écartés',
  exemptionId: 'Dérogation',
  expiresAt: 'Valable jusqu’au',
  families: 'Familles',
  // La portée d'un changement de taux du 2026-08-21 au 2026-08-24 (`blastByNamedContexts`).
  familiesB2b: 'Familles B2B',
  familiesEmporter: 'Familles à emporter',
  familiesSurPlace: 'Familles sur place',
  fatG: 'Matières grasses',
  fee: 'Frais',
  field: 'Champ',
  fields: 'Champs modifiés',
  fileName: 'Fichier',
  firstName: 'Prénom',
  // Le franco (frais-et-livraison-offerte.md) : posé en 0a, appliqué au lot 1.
  freeDeliveryThresholdCents: 'Livraison offerte dès (HT)',
  // Le premier jour commandable, par clientèle (plan-premier-jour-commandable.md, J3).
  firstServiceDayB2b: 'Commandes des professionnels à partir du',
  firstServiceDayB2c: 'Commandes des particuliers à partir du',
  focal: 'Point focal',
  formeJuridique: 'Forme juridique',
  fr: 'Français',
  from: 'Avant',
  fromLabel: 'Rôle d’avant',
  fulfillmentDate: 'Jour de retrait ou de livraison',
  fulfillmentMethod: 'Mode de retrait ou de livraison',
  // Lot C4 : la génération d'une demande de remboursement (`order.refund_attempt_failed`).
  generation: 'Génération du remboursement',
  glycemicIndex: 'Index glycémique',
  gps: 'Point GPS',
  graceMinutes: 'Tolérance',
  grants: 'Droits',
  // Un RETRAIT, au comptoir ou chez le client : « remise » ne désigne que la
  // réduction de prix (CLAUDE.md racine, §8, décidé le 2026-09-12).
  // Les groupes d'une formule (`bundle.*`, F2a, 2026-10-19).
  groups: 'Groupes',
  handedOverAt: 'Retirée le',
  handedOverBy: 'Retrait validé par',
  hours: 'Plage horaire',
  minCartTotalCents: 'Montant minimum du panier',
  phrase: 'Phrase',
  pickup: 'Retrait',
  // Les clientèles du retrait d'un site (2026-10-15).
  pickupForB2b: 'Retrait pour les pros',
  pickupForB2c: 'Retrait pour les particuliers',
  hash: 'Empreinte',
  height: 'Hauteur',
  hiddenSkus: 'Articles retirés de la sélection',
  holder: 'Titulaire',
  // Lot C6 : le délai d'annulation appliqué à un particulier (`order.cancelled.policy`).
  hoursBefore: 'Délai avant le créneau (heures)',
  ics: 'Identifiant créancier (ICS)',
  id: 'Identifiant',
  image: 'Image',
  included: 'Articles inclus',
  ingredients: 'Ingrédients',
  isHidden: 'Opération masquée',
  it: 'Italien',
  key: 'Clé',
  kind: 'Sorte',
  label: 'Libellé',
  last4: 'Fin du numéro',
  lat: 'Latitude',
  lastName: 'Nom',
  lede: 'Accroche',
  lines: 'Lignes',
  lineRank: 'Ligne du lot',
  lng: 'Longitude',
  linkedUserId: 'Personne rapprochée',
  mayContain: 'Traces possibles',
  // Les textes des e-mails publiés (`mail_copy.published`, E4).
  mail: 'E-mail',
  media: 'Visuels',
  method: 'Mode',
  mode: 'Mode',
  name: 'Nom',
  // « Aucun allergène » déclaré sur un ingrédient (2026-10-26).
  noAllergen: 'Aucun allergène',
  note: 'Note',
  noteId: 'Note',
  offMenu: 'Article hors carte',
  openToB2b: 'Ouverte aux professionnels',
  openToB2c: 'Ouverte aux particuliers',
  options: 'Options',
  order: 'Ordre',
  orderCount: 'Bons',
  ordersOpenToB2b: 'Commandes ouvertes aux professionnels',
  ordersOpenToB2c: 'Commandes ouvertes aux particuliers',
  orderFrom: 'Ouverture des commandes',
  // L'annulation constatée : la cause, et la feuille d'une commande qui ne
  // partira jamais (`order.cancelled`, `packing_sheet.withdrawn`).
  observedCause: 'Cause constatée',
  orderId: 'Commande',
  orderNumber: 'Numéro de commande',
  orderUntil: 'Clôture des commandes',
  ordersTotalCents: 'Somme des bons',
  origin: 'Origine',
  outcome: 'Issue',
  owner: 'Détenteur',
  ownerUserId: 'Détenteur',
  pairing: 'Accord',
  parent: 'Famille parente',
  parentId: 'Famille parente',
  percent: 'Taux',
  person: 'Personne',
  pickupAddress: 'Point de retrait',
  pickupAddressId: 'Point de retrait',
  pickupColorB2b: 'Couleur du retrait pro',
  pickupColorB2c: 'Couleur du retrait particulier',
  pickupAddressIds: 'Points de retrait',
  pickupFrom: 'Premier jour de retrait',
  pickupMarginMinutes: 'Marge de retrait',
  pickupUntil: 'Dernier jour de retrait',
  placement: 'Emplacement',
  play: 'Coup recommandé',
  plural: 'Pluriel',
  pointOfSale: 'Point de vente',
  pointOfSaleId: 'Point de vente',
  policy: 'Règle appliquée',
  position: 'Rang',
  postalPrefixCount: 'Préfixes postaux',
  postalPrefixes: 'Préfixes postaux',
  previous: 'Avant',
  previousLabel: 'Libellé d’avant',
  previousStatus: 'Statut d’avant',
  previousValue: 'Valeur d’avant',
  priceCents: 'Prix TTC',
  priceMillicents: 'Prix HT',
  priority: 'Priorité',
  productName: 'Article',
  productRules: 'Règles par produit',
  promisedQuantity: 'Quantité promise',
  // Lot P : le prix pro HT saisi (`product.pricing_saved`, `product.pro_price_prefilled`).
  proPriceMillicents: 'Prix pro HT',
  // Le prix au kilo saisi, informatif (`product.pricing_saved`, 2026-10-28).
  proPricePerKgMillicents: 'Prix au kilo pro HT',
  proteinG: 'Protéines',
  publicPricePerKgTtcCents: 'Prix au kilo public TTC',
  // La case « afficher le prix au kilo en boutique » (`product.pricing_saved`, 2026-10-29).
  pricePerKgShown: 'Prix au kilo affiché en boutique',
  pricePerKgShownPublic: 'Prix au kilo affiché aux particuliers',
  pricePerKgShownPro: 'Prix au kilo affiché aux pros',
  providerId: 'Identifiant d’envoi',
  ratioBp: 'Rapport prix pro / prix public',
  quantity: 'Quantité',
  raisonSociale: 'Raison sociale',
  noShowAt: 'Déclarée non retirée le',
  noShowBy: 'Déclarée non retirée par',
  reviewedAt: 'Vérifiée le',
  reviewedRevision: 'Version vérifiée',
  withdrawnAt: 'Vérification retirée le',
  readyAt: 'Prête le',
  readyBy: 'Préparée par',
  reason: 'Motif',
  reasonCode: 'Motif choisi',
  proposalId: 'Proposition',
  recurrence: 'Récurrence',
  reference: 'Référence',
  requestId: 'Demande client',
  // Lot C4 : ce que l'annulation d'une payée a promis de rendre (`order.cancelled`).
  refund: 'Remboursement promis',
  regime: 'Ce qui était dû',
  released: 'Rendu à la réserve',
  undelivered: 'Commande qui ne partira jamais',
  remainderValueCents: 'Valeur du reliquat',
  // Le sort du reste d'un départ incomplet (`order.shortfall_decided`).
  remainder: 'Le reste',
  removed: 'Retirés',
  replacedMandate: 'Mandat remplacé',
  replacedMandateId: 'Mandat remplacé',
  resource: 'Clé de la ressource',
  resourceLabel: 'Ressource',
  resupplyColor: 'Teinte du réassort',
  transferColor: 'Couleur du transfert',
  // La sortie de réserve vers une boutique (plan A1, lot A1.4).
  resupplyId: 'Réassort',
  // La modification d'une commande (`order.revised`, plan de modification, M1).
  revisedBy: 'Modifiée par',
  revisedByCustomer: 'Modifiée par le client',
  revision: 'Révision',
  revisionId: 'Révision',
  role: 'Rôle',
  roleLabel: 'Rôle',
  ruleCount: 'Plages',
  saleUnit: 'Unité de vente',
  saltG: 'Sel',
  saturatedFatG: 'Acides gras saturés',
  scheme: 'Régime',
  scope: 'Portée',
  scopeId: 'Cible de la portée',
  score: 'Score',
  seoDescription: 'Description pour les moteurs de recherche',
  seoTitle: 'Titre pour les moteurs de recherche',
  // L'ordre des sections de chaque e-mail (`mail_copy.published`, E4, S3).
  sectionOrders: 'Ordre des sections',
  // La série d'une image de la médiathèque (L3, 2026-10-10).
  series: 'Série',
  serviceDay: 'Journée de service',
  shotOn: 'Prise de vue',
  showsOrderUntilTime: 'Heure de clôture affichée en boutique',
  signatureRequired: 'Signature exigée',
  signedAt: 'Signé le',
  singular: 'Singulier',
  siren: 'SIREN',
  siret: 'SIRET',
  skipped: 'Sautée',
  // Le point qui reçoit une sortie de réserve (plan A1, lot A1.4).
  site: 'Point',
  sku: 'SKU',
  skus: 'Articles',
  source: 'Source de la reprise',
  staffUserId: 'Fiche du personnel',
  stageApplied: 'Limite appliquée',
  startAt: 'Début',
  startDate: 'Début',
  startsOn: 'Premier jour',
  staffMayExceed: 'L’équipe peut passer outre',
  status: 'Statut',
  step: 'Étape',
  // Plan E9 : un remboursement arrêté attend un geste (`order.shortfall_refund_blocked`).
  stoppedAmount: 'Remboursement arrêté en attente',
  story: 'Histoire',
  subjectLabel: 'Sujet',
  subscriptionId: 'Panier récurrent',
  sugarsG: 'Sucres',
  summary: 'Ce que disait la décision',
  supply: 'Approvisionné',
  supportRequestId: 'Demande de contact',
  suspended: 'Compte suspendu',
  table: 'Table',
  // Le handle de collection d'un taux chez l'ancien canal de vente en ligne,
  // dérivé de son pourcentage (`tva-5-5`) : `tax_regime.*`, 2026-08-21 seulement.
  tag: 'Ancien canal — collection',
  tableCount: 'Tables',
  tags: 'Mots-clés',
  terms: 'Conditions de règlement',
  time: 'Heure',
  title: 'Titre',
  to: 'Après',
  toLabel: 'Nouveau rôle',
  totalAfterCents: 'Total après',
  totalBeforeCents: 'Total avant',
  totalCents: 'Total',
  transferMode: 'Mode du transfert',
  trigger: 'Déclencheur',
  triggerRef: 'Article ou famille déclencheur',
  unitsPerContainer: 'Unités par contenant',
  url: 'Image',
  userId: 'Personne',
  validFrom: 'Valable du',
  validTo: 'Valable jusqu’au',
  value: 'Valeur',
  variant: 'Déclinaison',
  variantId: 'Déclinaison',
  variants: 'Déclinaisons',
  vatByContext: 'Taux de TVA par contexte de vente',
  vatPercent: 'Taux de TVA',
  vatRatePercent: 'Taux de TVA',
  versionId: 'Version',
  via: 'Par',
  ville: 'Ville',
  voucher: 'Bon de fidélité',
  voucherValueCents: 'Valeur du bon',
  weekday: 'Jour de la semaine',
  weekdays: 'Jours de la semaine',
  weightGrams: 'Poids',
  weightMinGrams: 'Minimum au poids',
  weightStepGrams: 'Pas de saisie',
  width: 'Largeur',
  windowMode: 'Créneau ou échéance',
  x: 'X',
  y: 'Y',
};

/**
 * **Les exceptions par type** : là où le mot commun serait faux. Une clé
 * s'appelle d'un seul nom dans tout le catalogue, sauf quand un type l'emploie
 * dans un autre sens — `categoryId` désigne une FAMILLE de fiches partout,
 * mais une catégorie d'allergènes sur la forme d'avant le lot B de
 * `allergen_entry.updated`.
 *
 * Une surcharge, pas une copie : un type n'y porte que les clés qu'il dit
 * autrement. Tenue par le test de clôture comme le dictionnaire commun.
 */
export const KEY_LABELS_BY_TYPE: Readonly<
  Partial<Record<JournalFactType, Readonly<Record<string, string>>>>
> = {
  'allergen_entry.updated': { categoryId: 'Catégorie' },
  // L'historique d'une commande dit toujours sa base : HT (pro) ou TTC.
  'order.placed': { totalCents: 'Total TTC', totalPretaxCents: 'Total HT' },
  // La commande offerte (plan de la commande offerte, O-8).
  'order.offered': {
    offeredBy: 'Offerte par',
    nature: 'Nature de l’offre',
    offeredTotalCents: 'Valeur offerte (TTC)',
    offeredVatCents: 'Dont TVA',
  },
  'order.offer_revalued': {
    offeredTotalCents: 'Valeur offerte (TTC)',
    offeredVatCents: 'Dont TVA',
  },
  'order.revised': {
    totalBeforeCents: 'Total avant (TTC)',
    totalAfterCents: 'Total après (TTC)',
    pretaxBeforeCents: 'Total avant (HT)',
    pretaxAfterCents: 'Total après (HT)',
  },
  // Le livré corrigé après la remise (`plan-pointage-avant-facture.md`, § 33).
  'order.delivered_corrected': {
    billableBeforeCents: 'À facturer avant (bon remis)',
    billableAfterCents: 'À facturer après (bon corrigé)',
    replaced: 'Remplace une correction précédente',
  },
  // Le complément constaté après coup (`plan-pointage-avant-facture.md`, § 35).
  'order.supplement_recorded': {
    origin: 'Commande d’origine',
    receivedOn: 'Remis le (jour de l’origine)',
    pricedAsOf: 'Au prix du',
    totalHtCents: 'Montant (HT)',
    totalCents: 'Montant (TTC)',
  },
};

/**
 * Le libellé d'une clé — celui de son type d'abord, s'il en a un, puis le
 * commun —, ou `null` : c'est au détail de décider quoi faire d'une clé sans nom.
 */
export function keyLabel(key: string, type: string | null = null): string | null {
  // Import de TYPE seulement : le catalogue (et zod) n'a rien à faire ici.
  const byType: Readonly<Record<string, Readonly<Record<string, string>> | undefined>> =
    KEY_LABELS_BY_TYPE;
  const own = type !== null && Object.hasOwn(byType, type) ? byType[type] : undefined;
  if (own !== undefined && Object.hasOwn(own, key)) {
    return own[key] ?? null;
  }
  return Object.hasOwn(KEY_LABELS, key) ? (KEY_LABELS[key] ?? null) : null;
}
