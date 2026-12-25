import { domain, type ValueFamily } from './value-domain';

/**
 * **Le commerce** — prospects, rendez-vous, recommandations du cockpit
 * (famille `commerce` du catalogue des faits).
 */

/** L'étape où un prospect est passé (`lead.stage_changed`). */
export const LEAD_STATUS = domain('étape d’un prospect', {
  contacted: 'Contacté',
  qualified: 'Qualifié',
  negotiating: 'En négociation',
  converted: 'Converti',
  lost: 'Perdu',
});

/**
 * Les mêmes mots que le calendrier du commercial (`appointment-events.ts`,
 * `rendez-vous-page.ts`, `booking-policy-card.ts` — trois copies privées,
 * vérifié le 2026-09-19).
 */
export const APPOINTMENT_CHANNEL = domain('canal d’un rendez-vous', {
  phone: 'Téléphone',
  visio: 'Visio',
  onsite: 'Sur place',
});

/**
 * Les mêmes mots que la file du cockpit (`play-queue.ts`, `PLAY`, vérifié le
 * 2026-09-19). `lock_in`, `upgrade` et `win_back` ont quitté le cockpit au lot
 * P3 (2026-10-25) avec les particuliers ; les faits `reco.shown` passés les
 * portent encore, et le journal doit toujours savoir les dire.
 */
export const PLAY = domain('coup recommandé', {
  lock_in: 'Verrouiller',
  rescue: 'Rescousse',
  upgrade: 'Upgrade',
  win_back: 'Reconquête',
  nurture: 'Démarchage',
});

/** La langue d'un texte de la boutique publié (`shop_copy.published`). */
export const SHOP_COPY_LOCALE = domain('langue d’un texte de la boutique', {
  fr: 'Français',
  en: 'Anglais',
  it: 'Italien',
});

/**
 * La place des allergènes en boutique (`storefront.allergen_display_changed`,
 * 2026-10-27) — les mots du réglage de la page Vitrine.
 */
export const ALLERGEN_DISPLAY = domain('place des allergènes en boutique', {
  sheet: 'Sur la fiche ouverte seulement',
  gallery: 'Aussi dans la galerie',
});

/** Les textes avec lesquels un essai d'e-mail est parti (`mail_copy.trial_sent`). */
export const MAIL_COPY_SOURCE = domain('textes d’un essai d’e-mail', {
  draft: 'Brouillons',
  published: 'Textes publiés',
});

/**
 * La nature d'une identité d'envoi (`mail_copy.sender_changed`, U5 de
 * `mail/la-desinscription-et-l-accord.md`) : l'expéditeur des messages de
 * service, ou celui de la lettre d'information.
 */
export const MAIL_SENDER_NATURE = domain('nature d’un expéditeur d’e-mails', {
  transactional: 'Messages de service',
  marketing: 'Lettre d’information',
});

/** Ce qui déclenche une suggestion décidée (`staff_suggestion.*`, 2026-10-18). */
export const SUGGESTION_TRIGGER = domain('déclencheur d’une suggestion', {
  everywhere: 'Partout',
  product_in_cart: 'Article au panier',
  category_in_cart: 'Famille au panier',
  product_viewed: 'Fiche d’article ouverte',
});

/** Où une suggestion décidée s'affiche. */
export const SUGGESTION_PLACEMENT = domain('emplacement d’une suggestion', {
  cart: 'Panier',
  product: 'Fiche d’article',
  home: 'Accueil',
});

/** L'ordre entre suggestions concurrentes (`staff_suggestion_order.changed`). */
export const SUGGESTION_ORDER = domain('ordre des suggestions', {
  recent: 'La plus récente d’abord',
  priority: 'Par priorité',
});

/**
 * La visibilité d'un article réservé aux autres pros
 * (`catalog_item.reserved_visibility_set`, articles sur mesure, 2026-10-30).
 */
export const RESERVED_VISIBILITY = domain('visibilité d’un article réservé', {
  hidden: 'Invisible aux autres pros',
  visible_locked: 'Visible, non commandable',
});

/** Qui peut commander un article (`catalog_item.order_access_changed`). */
export const ORDER_ACCESS = domain('qui peut commander un article', {
  everyone: 'Tout le monde',
  selected_accounts: 'Certains clients',
  staff_only: 'Équipe seulement',
});

/** Combien de cadeaux par commande (`order_gift_offer.*`) : `GIFT_OFFER_RULES` des contrats. */
export const GIFT_OFFER_RULE = domain('règle d’une offre cadeau', {
  per_item: 'Un par article de l’opération',
  per_order: 'Un par commande',
});

export const COMMERCE_VALUES: ValueFamily = {
  enums: [
    LEAD_STATUS,
    APPOINTMENT_CHANNEL,
    PLAY,
    SHOP_COPY_LOCALE,
    ALLERGEN_DISPLAY,
    MAIL_COPY_SOURCE,
    MAIL_SENDER_NATURE,
    SUGGESTION_TRIGGER,
    SUGGESTION_PLACEMENT,
    SUGGESTION_ORDER,
    RESERVED_VISIBILITY,
    ORDER_ACCESS,
    GIFT_OFFER_RULE,
  ],
  literals: {
    // `lead.converted` : converti à la main, ou rapproché à l'inscription.
    manual: 'À la main',
    registration: 'À l’inscription du client',
  },
};
