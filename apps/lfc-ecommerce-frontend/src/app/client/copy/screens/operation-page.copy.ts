import type { LocaleCode } from '../../client-locale.service';

/**
 * **Ce que dit la page d'une opération** (`/operation/:key`, décision G4 de
 * `documentation/operations-datees/plan-galette-des-rois-b2c.md`).
 *
 * Le nom, le chapô, l'image et les dates viennent de l'opération elle-même :
 * rien ici ne les répète.
 */
export interface OperationPageCopy {
  readonly proLead: string;
  readonly proSignIn: string;
  readonly countdown: {
    readonly title: string;
    /** `{date}` et `{time}` — l'ouverture des commandes, à l'heure de Paris. */
    readonly opensOn: string;
    readonly days: string;
    readonly hours: string;
    readonly minutes: string;
    readonly seconds: string;
  };
  readonly chooseDay: string;
  /** Le bandeau du cadeau de la galette ; une autre opération a l'annonce ordinaire. */
  readonly giftBand: {
    readonly title: string;
    /** `{limit}` — le seuil de l'offre, en commandes. */
    readonly perItem: string;
    readonly perOrder: string;
    readonly terms: string;
  };
  readonly itemsTitle: string;
  /** Le même titre, sur la page de la galette. */
  readonly galetteItemsTitle: string;
  /** Ce qui se vend à côté des galettes. */
  readonly extras: {
    readonly title: string;
    readonly add: string;
    readonly more: string;
    readonly less: string;
  };
  /** La carte de réservation de la galette. */
  readonly booking: {
    readonly cta: string;
    readonly lead: string;
    readonly size: string;
    readonly more: string;
    readonly less: string;
    readonly house: string;
    readonly day: string;
    readonly slot: string;
    readonly pick: string;
    readonly noSlot: string;
    /** Le point choisi vend encore aujourd'hui sur sa vitrine. */
    readonly pickupToday: string;
    /** `{left}` la durée, `{day}` « demain ». */
    readonly timeLeft: string;
    /** Plus de six heures devant soi : `{time}` l'heure limite, `{day}`. */
    readonly orderBefore: string;
    readonly details: string;
    /** `{count}` pièces offertes de `{gift}`. */
    readonly gift: string;
    readonly submit: string;
  };
  readonly pickup: {
    readonly title: string;
    readonly lead: string;
  };
  readonly missing: { readonly title: string; readonly subtitle: string };
  readonly failed: { readonly title: string; readonly retry: string };
  readonly loading: string;
}

export const OPERATION_PAGE_FR: OperationPageCopy = {
  proLead: 'Vous êtes professionnel ?',
  proSignIn: 'Se connecter',
  countdown: {
    title: 'Ouverture des commandes dans',
    opensOn: 'Les commandes ouvrent le {date} à {time}.',
    days: 'jours',
    hours: 'heures',
    minutes: 'minutes',
    seconds: 'secondes',
  },
  chooseDay: 'Choisir mon jour de retrait',
  giftBand: {
    title: 'La galette divise, le cidre réconcilie',
    perItem: 'Une bouteille offerte par galette, aux {limit} premières commandes.',
    perOrder: 'Une bouteille offerte par commande, aux {limit} premières commandes.',
    terms:
      'Offre réservée aux particuliers majeurs. L’abus d’alcool est dangereux pour la santé, à consommer avec modération.',
  },
  itemsTitle: 'Je choisis',
  galetteItemsTitle: 'Réserve ta galette',
  extras: {
    title: 'Plus de cidre ?',
    add: 'Ajouter une bouteille',
    more: 'Une bouteille de plus',
    less: 'Une bouteille de moins',
  },
  booking: {
    cta: 'Je réserve ma galette',
    lead: 'Pour quatre ou pour six ? Choisis la taille et la boutique où retirer ta commande.',
    size: 'Mes galettes',
    more: 'Une galette de plus',
    less: 'Une galette de moins',
    house: 'Je choisis mon retrait',
    day: 'Date',
    slot: 'Créneau',
    pick: 'Choisir',
    noSlot: 'Aucun créneau ce jour-là. Choisis une autre date.',
    pickupToday: 'Retrait possible aujourd’hui',
    timeLeft: 'Plus que {left} pour commander pour {day} !',
    orderBefore: 'Commande avant {time} pour {day}.',
    details: 'Composition et allergènes',
    gift: 'Offert : {count} × {gift}',
    submit: 'Continuer',
  },
  pickup: {
    title: 'À retirer dans nos boutiques',
    lead: 'Tu choisis la boutique et l’heure, on te la garde.',
  },
  missing: {
    title: 'Rien à commander ici pour le moment',
    subtitle: 'Cette opération est terminée, ou pas encore annoncée.',
  },
  failed: {
    title: 'La page n’a pas pu se charger',
    retry: 'Réessayer',
  },
  loading: 'Chargement de l’opération…',
};

export const OPERATION_PAGE_EN: OperationPageCopy = {
  proLead: 'Are you a business customer?',
  proSignIn: 'Sign in',
  countdown: {
    title: 'Orders open in',
    opensOn: 'Orders open on {date} at {time}.',
    days: 'days',
    hours: 'hours',
    minutes: 'minutes',
    seconds: 'seconds',
  },
  chooseDay: 'Choose my pickup day',
  giftBand: {
    title: 'The galette divides, the cider reconciles',
    perItem: 'One free bottle with each galette, for the first {limit} orders.',
    perOrder: 'One free bottle with each order, for the first {limit} orders.',
    terms:
      'Offer for private customers of legal drinking age. Alcohol abuse is dangerous for your health, drink in moderation.',
  },
  itemsTitle: 'I choose',
  galetteItemsTitle: 'Reserve your galette',
  extras: {
    title: 'More cider?',
    add: 'Add a bottle',
    more: 'One more bottle',
    less: 'One less bottle',
  },
  booking: {
    cta: 'I reserve my galette',
    lead: 'For four or for six? Pick the size and the shop where you will collect your order.',
    size: 'My galettes',
    more: 'One more galette',
    less: 'One less galette',
    house: 'I choose my pickup',
    day: 'Date',
    slot: 'Time slot',
    pick: 'Choose',
    noSlot: 'No slot that day. Pick another date.',
    pickupToday: 'Pickup available today',
    timeLeft: 'Only {left} left to order for {day}!',
    orderBefore: 'Order before {time} for {day}.',
    details: 'Ingredients and allergens',
    gift: 'Free: {count} × {gift}',
    submit: 'Continue',
  },
  pickup: {
    title: 'Pick up at our shops',
    lead: 'You choose the shop and the time, we keep it for you.',
  },
  missing: {
    title: 'Nothing to order here right now',
    subtitle: 'This event is over, or not announced yet.',
  },
  failed: {
    title: 'The page could not load',
    retry: 'Try again',
  },
  loading: 'Loading the event…',
};

export const OPERATION_PAGE_IT: OperationPageCopy = {
  proLead: 'Siete professionisti?',
  proSignIn: 'Accedi',
  countdown: {
    title: 'Gli ordini aprono tra',
    opensOn: 'Gli ordini aprono il {date} alle {time}.',
    days: 'giorni',
    hours: 'ore',
    minutes: 'minuti',
    seconds: 'secondi',
  },
  chooseDay: 'Scegliere il giorno del ritiro',
  giftBand: {
    title: 'La galette divide, il sidro riconcilia',
    perItem: 'Una bottiglia in omaggio per ogni galette, per i primi {limit} ordini.',
    perOrder: 'Una bottiglia in omaggio per ogni ordine, per i primi {limit} ordini.',
    terms:
      'Offerta riservata ai privati maggiorenni. L’abuso di alcol è pericoloso per la salute, consumare con moderazione.',
  },
  itemsTitle: 'Scelgo',
  galetteItemsTitle: 'Prenota la tua galette',
  extras: {
    title: 'Altro sidro?',
    add: 'Aggiungere una bottiglia',
    more: 'Una bottiglia in più',
    less: 'Una bottiglia in meno',
  },
  booking: {
    cta: 'Prenoto la mia galette',
    lead: 'Per quattro o per sei? Scegli la misura e il negozio dove ritirare il tuo ordine.',
    size: 'Le mie galette',
    more: 'Una galette in più',
    less: 'Una galette in meno',
    house: 'Scelgo il ritiro',
    day: 'Data',
    slot: 'Fascia oraria',
    pick: 'Scegliere',
    noSlot: 'Nessuna fascia quel giorno. Scegli un’altra data.',
    pickupToday: 'Ritiro possibile oggi',
    timeLeft: 'Ancora {left} per ordinare per {day}!',
    orderBefore: 'Ordina prima delle {time} per {day}.',
    details: 'Ingredienti e allergeni',
    gift: 'In omaggio: {count} × {gift}',
    submit: 'Continua',
  },
  pickup: {
    title: 'Da ritirare nelle nostre botteghe',
    lead: 'Scegliete la bottega e l’ora, noi ve la teniamo da parte.',
  },
  missing: {
    title: 'Per ora niente da ordinare qui',
    subtitle: 'L’iniziativa è terminata, o non ancora annunciata.',
  },
  failed: {
    title: 'Impossibile caricare la pagina',
    retry: 'Riprovare',
  },
  loading: 'Caricamento dell’iniziativa…',
};

const DICTIONARIES: Readonly<Record<LocaleCode, OperationPageCopy>> = {
  fr: OPERATION_PAGE_FR,
  en: OPERATION_PAGE_EN,
  it: OPERATION_PAGE_IT,
};

/** Le dictionnaire de la langue choisie. */
export function operationPageCopy(locale: LocaleCode): OperationPageCopy {
  return DICTIONARIES[locale];
}
