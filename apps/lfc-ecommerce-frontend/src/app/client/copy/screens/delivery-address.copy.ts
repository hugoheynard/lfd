import type { LocaleCode } from '../../client-locale.service';

/**
 * **Ce que dit la porte du coursier** — « On livre où ? », ouverte depuis
 * l'accueil pro.
 *
 * 🔴 CE DIALOGUE N'A QU'UN VOLET, et c'est une correction, pas une amputation.
 * Celui de `/nouvelle-commande` en a deux : l'adresse, puis une grille d'heures
 * de livraison. Cette grille est **décorative** — `requestedWindow` ne part
 * qu'en RETRAIT, et ses heures viennent de `DELIVERY_SLOTS`, qui dit lui-même
 * n'affirmer rien de vrai. La supprimer ne retire rien de la commande.
 *
 * ⚠️ Pas de saisie d'adresse libre non plus : cette porte est celle d'un PRO,
 * dont le carnet appartient à sa société et se tient dans « Mon compte ». Un
 * champ libre y créerait une adresse que personne ne retrouverait au bon de
 * livraison suivant.
 */
export interface DeliveryAddressCopy {
  readonly kicker: string;
  readonly title: string;
  readonly lead: string;

  /** Sur l'adresse que le carnet marque par défaut. */
  readonly defaultTag: string;

  /**
   * `{fee}` — le tarif de la zone, dans sa FORME : un montant, ou un
   * pourcentage du panier. L'écran ne convertit pas l'un en l'autre : il ne
   * connaît pas le panier au moment où il l'affiche.
   */
  readonly fee: string;
  /** Une adresse dont le code postal ne tombe dans aucune zone servie. */
  readonly outOfZone: string;
  /**
   * `{window}` — la fenêtre que le CARNET déclare pour cette adresse.
   *
   * 🔴 La seule heure de livraison qui ait une source. Elle DISPARAÎT quand
   * l'adresse n'en déclare aucune : une adresse sans créneau se livre dans la
   * tournée, et annoncer une heure serait la promesse qu'on refuse d'écrire.
   *
   * Le serveur l'applique à la commande à partir de `deliveryAddressId`, qui
   * part avec elle depuis le 2026-09-29 (cf. le composant).
   */
  readonly window: string;

  /** Carnet vide : on le dit, et on dit où il se remplit. */
  readonly empty: {
    readonly title: string;
    readonly subtitle: string;
  };

  /**
   * **La saisie LIBRE** — pour qui n'a pas de carnet (Hugo, 2026-09-21 : « le
   * visiteur doit pouvoir taper son adresse »).
   *
   * 🔴 Elle ne s'ouvre qu'à qui n'a PAS de société. Un pro qui taperait une
   * adresse ici créerait une livraison que son carnet ne retrouverait pas au
   * bon de livraison suivant — c'est la raison qui fermait cette porte, et elle
   * reste vraie pour lui.
   *
   * ⚠️ Rien n'est ENREGISTRÉ : ces champs servent cette commande-là. Le
   * visiteur n'a pas de compte où ranger une adresse.
   */
  readonly free: {
    readonly title: string;
    readonly lead: string;
    readonly ligne1: string;
    readonly ligne1Placeholder: string;
    readonly ligne2: string;
    readonly ligne2Placeholder: string;
    readonly codePostal: string;
    readonly codePostalPlaceholder: string;
    readonly ville: string;
    readonly villePlaceholder: string;
    /** Le code postal ne tombe dans aucune zone — dit sous le champ. */
    readonly noZone: string;
  };

  /**
   * **L'heure de la livraison** (CA3, CA1b — 2026-10-03) : une livraison ne
   * part plus sans fenêtre. En échéance, on choisit une heure limite ; en
   * créneau, celui du carnet vaut, et on n'en demande un que s'il manque.
   */
  /**
   * Le jour de la livraison (Hugo, 2026-10-13) : le libellé du choix, et les
   * deux journées qui se disent d'un mot (cf. `serviceDayLabel`).
   */
  readonly day: {
    readonly label: string;
    readonly today: string;
    readonly tomorrow: string;
    /** Le lien qui renvoie au panneau du jour (2026-10-27). */
    readonly change: string;
  };

  readonly when: {
    readonly before: string;
    readonly deadline: string;
    readonly deadlinePlaceholder: string;
    /** L'heure tapée — saisie libre seulement, un visiteur n'a pas d'heure inscrite. */
    readonly otherLabel: string;
    readonly slotStart: string;
    readonly slotEnd: string;
    /** Plusieurs créneaux au carnet ce jour-là (CA3b) : on en choisit un. */
    readonly slot: string;
    readonly slotPlaceholder: string;
    /** Sous l'action tant qu'il manque l'heure : ce qu'il faut faire. */
    readonly missingDeadline: string;
    readonly missingSlot: string;
    readonly missingBookSlot: string;
    /**
     * L'adresse du carnet n'a aucune heure inscrite ce jour-là : seules les
     * heures inscrites sont valides (Hugo, 2026-10-12), elle se règle ailleurs.
     */
    readonly noneRegistered: string;
    /**
     * La zone livrée génère ses heures et n'en a aucune ce jour-là : seules
     * celles de sa grille sont valides (lot Z3) — on change de jour.
     */
    readonly noneInZone: string;
  };

  /**
   * L'action, sans montant (Hugo, 2026-10-27 : « juste composer mon panier ») :
   * les frais se lisent sur la ligne « Frais » du dialogue. `{fee}` y reste
   * permis, pour qui voudrait le remettre.
   */
  readonly cta: string;
  readonly ctaIdle: string;
  readonly close: string;
}

export const DELIVERY_ADDRESS_FR: DeliveryAddressCopy = {
  kicker: 'Livraison',
  title: 'On livre où ?',
  lead: 'Les frais de coursier dépendent de la zone, jamais du contenu du panier — vous les voyez avant de composer.',
  defaultTag: 'Par défaut',
  fee: 'Frais · {fee} €',
  outOfZone: 'Hors zone — le retrait, lui, reste ouvert.',
  window: 'Livrée {window}',
  empty: {
    title: 'Aucune adresse au carnet',
    subtitle: 'Les adresses de livraison se règlent dans « Mon compte ».',
  },
  free: {
    title: 'Votre adresse',
    lead: 'Elle sert à cette commande. Les frais dépendent de la zone, jamais du contenu du panier.',
    ligne1: 'Adresse',
    ligne1Placeholder: 'Numéro et rue',
    ligne2: 'Complément',
    ligne2Placeholder: 'Bâtiment, étage, digicode',
    codePostal: 'Code postal',
    codePostalPlaceholder: '73150',
    ville: 'Ville',
    villePlaceholder: 'Val d’Isère',
    noZone: 'Nous ne livrons pas encore ce code postal — le retrait, lui, reste ouvert.',
  },
  day: {
    label: 'Jour de livraison',
    today: 'Aujourd’hui',
    tomorrow: 'Demain',
    change: 'Je change de date',
  },
  when: {
    before: 'avant',
    deadline: 'Livrée avant',
    deadlinePlaceholder: 'Choisissez une heure',
    otherLabel: 'Livrée avant (heure)',
    slotStart: 'Livrée à partir de',
    slotEnd: 'Livrée avant',
    slot: 'Créneau de livraison',
    slotPlaceholder: 'Choisissez un créneau',
    missingDeadline:
      'Une livraison se commande avec une heure : indiquez avant quelle heure livrer.',
    missingSlot: 'Une livraison se commande avec une heure : indiquez un créneau, début et fin.',
    missingBookSlot: 'Une livraison se commande avec une heure : choisissez un de vos créneaux.',
    noneRegistered:
      'Aucune heure de livraison n’est inscrite sur cette adresse pour ce jour. Les heures se règlent avec votre commercial, dans « Mon compte » — le retrait, lui, reste ouvert.',
    noneInZone:
      'Nous ne livrons pas cette adresse ce jour-là. Choisissez un autre jour — le retrait, lui, reste ouvert.',
  },
  cta: 'Composer mon panier',
  ctaIdle: 'Choisissez une adresse',
  close: 'Fermer',
};

export const DELIVERY_ADDRESS_EN: DeliveryAddressCopy = {
  kicker: 'Delivery',
  title: 'Where do we deliver?',
  lead: 'Courier fees depend on the zone, never on what is in the basket — you see them before you shop.',
  defaultTag: 'Default',
  fee: 'Fee · {fee} €',
  outOfZone: 'Out of zone — pickup is still open.',
  window: 'Delivered {window}',
  empty: {
    title: 'No address in the book',
    subtitle: 'Delivery addresses are managed in “My account”.',
  },
  free: {
    title: 'Your address',
    lead: 'It is used for this order. Fees depend on the zone, never on what is in the basket.',
    ligne1: 'Address',
    ligne1Placeholder: 'Number and street',
    ligne2: 'Extra details',
    ligne2Placeholder: 'Building, floor, door code',
    codePostal: 'Postcode',
    codePostalPlaceholder: '73150',
    ville: 'Town',
    villePlaceholder: 'Val d’Isère',
    noZone: 'We do not deliver to this postcode yet — pickup is still open.',
  },
  day: { label: 'Delivery day', today: 'Today', tomorrow: 'Tomorrow', change: 'Change the date' },
  when: {
    before: 'before',
    deadline: 'Delivered before',
    deadlinePlaceholder: 'Pick a time',
    otherLabel: 'Delivered before (time)',
    slotStart: 'Delivered from',
    slotEnd: 'Delivered before',
    slot: 'Delivery slot',
    slotPlaceholder: 'Pick a slot',
    missingDeadline: 'A delivery needs a time: say before when to deliver.',
    missingSlot: 'A delivery needs a time: give a slot, start and end.',
    missingBookSlot: 'A delivery needs a time: pick one of your slots.',
    noneRegistered:
      'No delivery time is set on this address for that day. Times are agreed with your sales contact, in “My account” — pickup is still open.',
    noneInZone:
      'We do not deliver to this address on that day. Pick another day — pickup is still open.',
  },
  cta: 'Fill my basket',
  ctaIdle: 'Pick an address',
  close: 'Close',
};

export const DELIVERY_ADDRESS_IT: DeliveryAddressCopy = {
  kicker: 'Consegna',
  title: 'Dove consegniamo ?',
  lead: 'Le spese del corriere dipendono dalla zona, mai dal contenuto del carrello — le vedete prima di comporre.',
  defaultTag: 'Predefinito',
  fee: 'Spese · {fee} €',
  outOfZone: 'Fuori zona — il ritiro resta aperto.',
  window: 'Consegnata {window}',
  empty: {
    title: 'Nessun indirizzo in rubrica',
    subtitle: 'Gli indirizzi di consegna si impostano in « Il mio account ».',
  },
  free: {
    title: 'Il vostro indirizzo',
    lead: 'Serve per questo ordine. Le spese dipendono dalla zona, mai dal contenuto del carrello.',
    ligne1: 'Indirizzo',
    ligne1Placeholder: 'Numero e via',
    ligne2: 'Dettagli',
    ligne2Placeholder: 'Edificio, piano, codice',
    codePostal: 'CAP',
    codePostalPlaceholder: '73150',
    ville: 'Città',
    villePlaceholder: 'Val d’Isère',
    noZone: 'Non consegniamo ancora a questo CAP — il ritiro resta aperto.',
  },
  day: {
    label: 'Giorno di consegna',
    today: 'Oggi',
    tomorrow: 'Domani',
    change: 'Cambio data',
  },
  when: {
    before: 'entro le',
    deadline: 'Consegnata entro le',
    deadlinePlaceholder: 'Scegliete un orario',
    otherLabel: 'Consegnata entro le (orario)',
    slotStart: 'Consegnata dalle',
    slotEnd: 'Consegnata entro le',
    slot: 'Fascia di consegna',
    slotPlaceholder: 'Scegliete una fascia',
    missingDeadline: 'Una consegna si ordina con un orario: indicate entro che ora consegnare.',
    missingSlot: 'Una consegna si ordina con un orario: indicate una fascia, inizio e fine.',
    missingBookSlot: 'Una consegna si ordina con un orario: scegliete una delle vostre fasce.',
    noneRegistered:
      'Nessun orario di consegna è registrato su questo indirizzo per quel giorno. Gli orari si concordano con il vostro commerciale, in « Il mio account » — il ritiro resta aperto.',
    noneInZone:
      'Non consegniamo a questo indirizzo in quel giorno. Scegliete un altro giorno — il ritiro resta aperto.',
  },
  cta: 'Comporre il carrello',
  ctaIdle: 'Scegliete un indirizzo',
  close: 'Chiudi',
};

const DICTIONARIES: Readonly<Record<LocaleCode, DeliveryAddressCopy>> = {
  fr: DELIVERY_ADDRESS_FR,
  en: DELIVERY_ADDRESS_EN,
  it: DELIVERY_ADDRESS_IT,
};

/** Le dictionnaire de la langue choisie. */
export function deliveryAddressCopy(locale: LocaleCode): DeliveryAddressCopy {
  return DICTIONARIES[locale];
}
