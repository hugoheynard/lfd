import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { clientNumber } from '../client-number';
import { journalLevelLabel } from '../../feature-levels';
import { entries, nameOf, optional, recordOf, strings, type Payload } from '../payload-read';
import {
  byActor,
  cite,
  citePerson,
  citedName,
  fieldList,
  fromTo,
  inUnit,
  name,
  plain,
  said,
  subject,
  subjectLabelOf,
  text,
  value,
  valueIn,
  type Phrase,
  type PhraseFact,
  type Segment,
} from '../phrase';
import {
  ACTIVATION_STEP,
  CLIENT_NOTE_ACTION,
  COMPANY_CONTACT_MODE,
  COMPANY_ROLE,
  COMPANY_STATUS_ACTION,
  DEFERRED_TERM,
  FULFILLMENT_METHOD,
  LOGIN_PROVIDER,
  PROCEDURE_ACTION,
  RECURRENCE,
  SUPPORT_CHANNEL,
} from '../values/accounts-values';
import { PICKUP_POINT } from './orders-phrases';
import { labelIn } from '../values';
import { CRATE_PICKUP_DAY, DOORSTEP_RULE } from '../values/orders-values';

/**
 * **Les comptes et les paniers** — une société, les personnes qui y entrent,
 * leurs paniers récurrents, leurs demandes de contact et les accès aux
 * fonctionnalités (famille `accountsAndCarts` du catalogue des faits, lot D du
 * plan des phrases, 2026-09-19). Guide : en tête de `phrase-registry.ts`.
 *
 * Le sujet d'un fait `company.*` est la société, dite « le client « … » » et
 * liée à sa fiche ; une ligne d'avant le lot B, qui ne porte pas son nom, dit
 * « un client » — le lien et l'identifiant restent sur la ligne.
 *
 * 🔴 Aucune phrase ne dit une coordonnée : une adresse se dit par sa ville et
 * son code postal, un RIB par ses quatre derniers caractères, une personne par
 * son nom. L'adresse e-mail d'une dérogation d'accès reste au détail, telle
 * que la charge la porte (`documentation/droits-et-permissions/todo-derogations-d-acces.md`).
 */

/**
 * Les types dont une charge hors schéma ne se rend PAS brute dans le détail :
 * leur schéma garantit qu'aucun contenu n'y entre, et une charge qui n'y
 * répondrait pas ne doit pas le faire entrer par l'écran.
 */
export const NO_RAW_DETAIL: ReadonlySet<string> = new Set<JournalFactType>([
  'company.client_note_edited_by_staff',
]);

/** Comment le client se dit selon sa place dans la phrase. */
type ClientCase = 'the' | 'of' | 'to';

const CLIENT_WITHOUT_NAME: Readonly<Record<ClientCase, string>> = {
  the: 'un client',
  of: 'd’un client',
  to: 'à un client',
};

const CLIENT_NAMED: Readonly<Record<ClientCase, string>> = {
  the: 'le client',
  of: 'du client',
  to: 'au client',
};

/** « le client « Café des Halles » », lié à sa fiche — « un client » sur une ligne sans nom. */
function client(fact: PhraseFact, form: ClientCase): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null
    ? [text(CLIENT_WITHOUT_NAME[form])]
    : [text(`${CLIENT_NAMED[form]} « `), subject(fact, label), text(' »')];
}

/** Une phrase sur le client : « <auteur> <avant> le client « X »<après> ». */
function onClient(
  before: string,
  form: ClientCase,
  after: readonly Segment[] = [],
  consumed: readonly string[] = [],
): Phrase {
  return (fact) =>
    byActor(fact, [text(before), ...client(fact, form), ...after], ['subjectLabel', ...consumed]);
}

/** « Paris (75011) » — la ville et le code postal d'une adresse, ou ce qu'on en a. */
function placeOf(record: Payload | null): string | null {
  const town = optional(record?.['ville']);
  const postcode = optional(record?.['codePostal']);
  if (town !== null && postcode !== null) {
    return `${town} (${postcode})`;
  }
  return town ?? postcode;
}

/**
 * L'adresse de livraison citée : dans `address` (forme courante), à plat
 * (`addressId`, `ville`, `codePostal`, formes d'avant), ou par son seul id.
 * `of` : après « de » — « de l'adresse… », « d'une adresse… ».
 */
function deliveryAddress(p: Payload, of = false): Segment[] {
  const cited = recordOf(p['address']);
  const place = placeOf(cited) ?? placeOf(p);
  if (place !== null) {
    return [text(of ? 'de l’adresse à ' : 'l’adresse de livraison à '), name(place)];
  }
  const id = optional(cited?.['id']) ?? optional(p['addressId']);
  const noun = of ? 'd’une adresse de livraison' : 'une adresse de livraison';
  return [text(id === null ? noun : `${noun} (identifiant ${id})`)];
}

const ADDRESS_KEYS = ['address', 'addressId', 'ville', 'codePostal'];

/** « rôle : administrateur » — le rôle d'un contact ou d'un accès. */
function roleOf(raw: unknown): Segment[] {
  return optional(raw) === null
    ? []
    : [text(', rôle : '), valueIn(COMPANY_ROLE, raw, { inSentence: true })];
}

/** « le contact Jean Dupont », « un contact (identifiant cc_1) ». */
function contactOf(p: Payload): Segment[] {
  const cited = p['contact'] ?? p['contactId'];
  const called = citedName(cited);
  return called === null ? citePerson(cited, 'un contact') : [text('le contact '), name(called)];
}

const CONTACT_KEYS = ['contact', 'contactId', 'role'];

/** « …1234 (Café des Halles SARL) » — un RIB par sa fin et son titulaire, jamais l'IBAN. */
function ribOf(raw: unknown): Segment[] {
  const rib = recordOf(raw);
  const last4 = optional(rib?.['last4']);
  const holder = optional(rib?.['holder']);
  return [
    value(last4 === null ? 'un RIB' : `…${last4}`),
    ...(holder === null ? [] : [text(' ('), name(holder), text(')')]),
  ];
}

/** « paiement au compte » — des conditions de règlement. */
function termsOf(raw: unknown): Segment[] {
  const terms = Array.isArray(raw) ? raw : [];
  return terms.flatMap((term, index) => [
    ...(index === 0 ? [] : [text(', ')]),
    valueIn(DEFERRED_TERM, term, { inSentence: true }),
  ]);
}

/**
 * Le sujet quand c'est la personne qui agit sur son propre compte : le nom
 * figé est celui de l'auteur, la phrase ne le répète pas. S'il en diffère — ou
 * si l'auteur n'a pas de nom —, le moteur l'ajoute en fin de phrase.
 */
function selfLabel(fact: PhraseFact): string[] {
  return subjectLabelOf(fact) === fact.actor ? ['subjectLabel'] : [];
}

/** « Jean Dupont », sans guillemets : le sujet d'un fait est ici une personne. */
function person(fact: PhraseFact, someone: string): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null ? [text(someone)] : [subject(fact, label)];
}

/** Pour qui : le client (sujet `company`), ou la personne (sujet `user`). */
function forWhom(fact: PhraseFact): Segment[] {
  if (subjectLabelOf(fact) === null) {
    return [];
  }
  return fact.subjectType === 'company'
    ? [text(', pour '), ...client(fact, 'the')]
    : [text(', pour '), ...person(fact, '')];
}

// ─── La société ─────────────────────────────────────────────────────────────

/**
 * « Jean Dupont a déclaré sa société « Café des Halles » » (le client, seul) ou
 * « Colette Martin a ouvert le compte du client « Café des Halles » » (l'équipe),
 * puis le détenteur — « sans détenteur » quand l'équipe ouvre sans lui. Le
 * détenteur qui est l'auteur lui-même ne se répète pas : « Jean Dupont a
 * déclaré sa société », c'est déjà dire qu'il la détient.
 */
const companyDeclared: Phrase = (fact) => {
  const p = fact.payload;
  const self = p['via'] === 'self';
  const label = subjectLabelOf(fact);
  const own = label === null ? [] : [text(' « '), subject(fact, label), text(' »')];
  const head = self
    ? [text('a créé son compte pro : société'), ...own]
    : [text('a ouvert le compte '), ...client(fact, 'of')];
  const owner = p['owner'] ?? p['ownerUserId'];
  const cited = owner === null || owner === undefined ? null : citePerson(owner);
  const holder =
    cited === null
      ? [text(', sans détenteur')]
      : plain(cited) === fact.actor
        ? []
        : [text(', détenteur : '), ...cited];
  return byActor(fact, [...head, ...holder], ['subjectLabel', 'via', 'owner', 'ownerUserId']);
};

/**
 * « Client X9F3K2 a créé son compte particulier » — la personne est le sujet,
 * pas « Le système » (l'abonné qui écrit le fait tourne en arrière-plan). Le
 * fait naît à la première connexion, quand le compte n'a encore aucune
 * société : c'est un compte particulier à cet instant. Ni nom ni adresse —
 * le numéro court suffit à désigner (RGPD). Un sujet `user` n'a pas de fiche
 * (`subject-routes.ts`, vérifié le 2026-11-07) : le numéro est en gras, sans lien.
 *
 * Les inscriptions anciennes portent encore `email` dans leur charge : la clé
 * est déclarée dite (`consumed`) pour que le détail ne l'affiche pas — le
 * journal ne montre plus l'adresse (décision RGPD de Hugo, 2026-11-07).
 */
const userRegistered: Phrase = (fact) => {
  const number = clientNumber(fact.subjectId);
  const who = number === null ? [text('Un client')] : [subject(fact, `Client ${number}`)];
  return said([...who, text(' a créé son compte particulier')], ['subjectLabel', 'email']);
};

/** « … a retiré la certification du KBIS du client « X », ce qui a suspendu son compte ». */
const kbisRevoked: Phrase = (fact) => {
  const suspended = fact.payload['suspended'] === true;
  return byActor(
    fact,
    [
      text('a retiré la certification de l’extrait KBIS '),
      ...client(fact, 'of'),
      ...(suspended ? [text(', ce qui a suspendu son compte')] : []),
    ],
    ['subjectLabel', ...(suspended ? ['suspended'] : [])],
  );
};

/** « … a déposé l'extrait KBIS du client « X » (kbis.pdf) » — le dépôt, par le client ou à sa place. */
const kbisUploaded: Phrase = (fact) => {
  const file = optional(fact.payload['fileName']);
  return byActor(
    fact,
    [
      text('a déposé l’extrait KBIS '),
      ...client(fact, 'of'),
      ...(file === null ? [] : [text(' ('), name(file), text(')')]),
    ],
    ['subjectLabel', 'fileName'],
  );
};

/**
 * « … a certifié l'extrait KBIS du client « X » (délivré le 12/08/2026) ».
 * Un fait d'avant la saisie de la date ne la porte pas : la phrase s'arrête.
 */
const kbisCertified: Phrase = (fact) => {
  const issuedOn = optional(fact.payload['issuedOn']);
  return byActor(
    fact,
    [
      text('a certifié l’extrait KBIS '),
      ...client(fact, 'of'),
      ...(issuedOn === null ? [] : [text(` (délivré le ${frenchDay(issuedOn)})`)]),
    ],
    ['subjectLabel', 'issuedOn'],
  );
};

/** `2026-08-12` → `12/08/2026` : un jour calendaire, sans fuseau. */
function frenchDay(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date ?? ''}/${month ?? ''}/${year ?? ''}`;
}

/** « … a modifié l'identité du client « X » : enseigne, numéro de TVA ». */
const identityEdited: Phrase = (fact) => {
  const fields = strings(fact.payload['fields']);
  return byActor(
    fact,
    [
      text('a modifié l’identité '),
      ...client(fact, 'of'),
      text(fields.length === 0 ? '' : ` : ${fieldList(fields)}`),
    ],
    ['subjectLabel', 'fields'],
  );
};

/** « … a accordé au client « X » les conditions de règlement : paiement au compte » ; une liste vide les retire. */
const paymentTermsGranted: Phrase = (fact) => {
  const terms = termsOf(fact.payload['terms']);
  return terms.length === 0
    ? byActor(
        fact,
        [text('a retiré les conditions de règlement '), ...client(fact, 'of')],
        ['subjectLabel', 'terms'],
      )
    : byActor(
        fact,
        [
          text('a accordé '),
          ...client(fact, 'to'),
          text(' les conditions de règlement : '),
          ...terms,
        ],
        ['subjectLabel', 'terms'],
      );
};

/**
 * « … a demandé le paiement au compte pour le client « X » », « … a retiré la
 * demande de paiement au compte du client « X » ».
 */
const paymentTermRequested: Phrase = (fact) => {
  const p = fact.payload;
  const term = (raw: unknown) => valueIn(DEFERRED_TERM, raw, { inSentence: true });
  const before = optional(p['before']);
  const after = optional(p['after']);
  const consumed = ['subjectLabel', 'before', 'after'];
  if (after === null) {
    return byActor(
      fact,
      [
        ...(before === null
          ? [text('a retiré la demande de règlement')]
          : [text('a retiré la demande de '), term(before)]),
        text(' '),
        ...client(fact, 'of'),
      ],
      consumed,
    );
  }
  return byActor(
    fact,
    [
      text('a demandé le '),
      term(after),
      text(' pour '),
      ...client(fact, 'the'),
      ...(before === null || before === after
        ? []
        : [text(' (au lieu de '), term(before), text(')')]),
    ],
    consumed,
  );
};

const STATUS_VERBS: Readonly<Record<string, string>> = {
  suspend: 'a suspendu le compte ',
  reactivate: 'a réactivé le compte ',
  terminate: 'a résilié le compte ',
};

/** « … a suspendu le compte du client « X » ». */
const statusChanged: Phrase = (fact) => {
  const action = fact.payload['action'];
  const verb = typeof action === 'string' ? STATUS_VERBS[action] : undefined;
  const reason = optional(fact.payload['reason']);
  return verb === undefined
    ? byActor(
        fact,
        [
          text('a changé le statut du compte '),
          ...client(fact, 'of'),
          text(' : '),
          valueIn(COMPANY_STATUS_ACTION, action, { inSentence: true }),
        ],
        ['subjectLabel', 'action'],
      )
    : byActor(
        fact,
        [
          text(verb),
          ...client(fact, 'of'),
          ...(reason === null ? [] : [text(' : '), value(reason)]),
        ],
        ['subjectLabel', 'action', 'reason'],
      );
};

/** « … a supprimé le compte du client « X » : Doublon ». */
const companyArchived: Phrase = (fact) => {
  const reason = optional(fact.payload['reason']);
  return byActor(
    fact,
    [
      text('a supprimé le compte '),
      ...client(fact, 'of'),
      ...(reason === null ? [] : [text(' : '), value(reason)]),
    ],
    ['subjectLabel', 'reason'],
  );
};

/**
 * « … a bloqué le prélèvement mensuel du client « X » : raison ». Fait né le
 * 2026-09-25 (plan « blocage du prélèvement », §1) ; phrase minimale posée avec
 * le fait pour que le registre reste complet — l'écran du lot 2 peut l'affiner.
 */
const directDebitBlocked: Phrase = (fact) => {
  const reason = optional(fact.payload['reason']);
  return byActor(
    fact,
    [
      text('a bloqué le prélèvement mensuel '),
      ...client(fact, 'of'),
      ...(reason === null ? [] : [text(' : '), value(reason)]),
    ],
    ['subjectLabel', 'reason'],
  );
};

/**
 * « … a activé le compte du client « X » » — ou, pour un site porté par son
 * principal actif, « … a activé automatiquement le compte du client « X »,
 * porté par « Y » » : le geste de l'équipe a rendu l'activation possible, il ne
 * l'a pas cliquée. Une charge sans `mode` est une activation manuelle.
 */
const companyActivated: Phrase = (fact) => {
  const carrier = fact.payload['mode'] === 'carried' ? nameOf(fact.payload['carriedBy']) : null;
  return carrier === null
    ? byActor(fact, [text('a activé le compte '), ...client(fact, 'of')], ['subjectLabel', 'mode'])
    : byActor(
        fact,
        [
          text('a activé automatiquement le compte '),
          ...client(fact, 'of'),
          text(', porté par '),
          name(carrier),
        ],
        ['subjectLabel', 'mode', 'carriedBy'],
      );
};

/** « … a enregistré l'adresse de facturation du client « X », à Paris (75011) ». */
const billingAddressSaved: Phrase = (fact) => {
  const place = placeOf(fact.payload);
  return byActor(
    fact,
    [
      text('a enregistré l’adresse de facturation '),
      ...client(fact, 'of'),
      ...(place === null ? [] : [text(', à '), name(place)]),
    ],
    ['subjectLabel', 'ville', 'codePostal'],
  );
};

/** « … a <verbe> l'adresse de livraison à Paris (75011) <liaison> le client « X » ». */
function onDeliveryAddress(verb: string, form: ClientCase, after = ''): Phrase {
  return (fact) =>
    byActor(
      fact,
      [
        text(`${verb} `),
        ...deliveryAddress(fact.payload),
        text(' '),
        ...client(fact, form),
        text(after),
      ],
      ['subjectLabel', ...ADDRESS_KEYS],
    );
}

/**
 * « … a modifié la procédure de livraison de l'adresse à Paris (75011) du
 * client « X » : étape ajoutée ». Le geste, jamais ce qui a été écrit.
 */
const deliveryProcedureEdited: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a modifié la procédure de livraison '),
      ...deliveryAddress(fact.payload, true),
      text(' '),
      ...client(fact, 'of'),
      text(' : '),
      valueIn(PROCEDURE_ACTION, fact.payload['action'], { inSentence: true }),
    ],
    // `companyId` (formes d'avant) répète le sujet de la ligne.
    ['subjectLabel', 'companyId', 'action', ...ADDRESS_KEYS],
  );

/**
 * « … a réglé la récupération de contenant entre 14:00 et 16:00, le
 * lendemain, à l'adresse à Paris (75011) du client « X » » — à 14:30, avant
 * 18:00 — ou l'a retirée.
 */
const deliveryCrateSet: Phrase = (fact) => {
  const crate = recordOf(fact.payload['crate']);
  const moment = crate === null ? null : crateMomentOf(crate);
  return byActor(
    fact,
    [
      ...(moment === null
        ? [text('a retiré la récupération de contenant ')]
        : [
            text(`a réglé la récupération de contenant ${moment}, `),
            valueIn(CRATE_PICKUP_DAY, crate?.['pickupDay'], { inSentence: true }),
            text(', '),
          ]),
      ...deliveryAddress(fact.payload, true),
      text(' '),
      ...client(fact, 'of'),
    ],
    ['subjectLabel', 'crate', ...ADDRESS_KEYS],
  );
};

/** « entre 14:00 et 16:00 », « à 14:30 », « avant 18:00 » ; `null` sans heure lisible. */
function crateMomentOf(crate: Payload): string | null {
  const time = crate['pickupTime'];
  if (typeof time !== 'string') {
    return null;
  }
  const end = crate['pickupEnd'];
  if (crate['mode'] === 'slot' && typeof end === 'string') {
    return `entre ${time} et ${end}`;
  }
  return crate['mode'] === 'deadline' ? `avant ${time}` : `à ${time}`;
}

/**
 * « … a réglé la décision à la porte sur « rapporter » à l'adresse à Paris
 * (75011) du client « X » » — ou l'a rendue au réglage de livraison
 * (`a-la-porte.md`, B3 bis).
 */
const deliveryDoorstepRuleSet: Phrase = (fact) => {
  const rule = fact.payload['rule'];
  return byActor(
    fact,
    [
      ...(rule === null || rule === undefined
        ? [text('a rendu au réglage de livraison la décision à la porte ')]
        : [
            text('a réglé la décision à la porte sur '),
            valueIn(DOORSTEP_RULE, rule, { inSentence: true }),
            text(' '),
          ]),
      ...deliveryAddress(fact.payload, true),
      text(' '),
      ...client(fact, 'of'),
    ],
    ['subjectLabel', 'rule', ...ADDRESS_KEYS],
  );
};

/**
 * « … a déplacé la porte de livraison de l'adresse à Chambéry (73000) du
 * client « X », d'après les livraisons » — ou son stationnement
 * (`gps-y-aller-et-position.md`, §6). Jamais les coordonnées : le fait ne
 * les porte pas.
 */
const deliveryAddressPointCorrected: Phrase = (fact) =>
  byActor(
    fact,
    [
      text(
        fact.payload['point'] === 'parking'
          ? 'a posé le stationnement '
          : 'a déplacé la porte de livraison ',
      ),
      ...deliveryAddress(fact.payload, true),
      text(' '),
      ...client(fact, 'of'),
      text(', d’après les livraisons'),
    ],
    ['subjectLabel', 'point', ...ADDRESS_KEYS],
  );

/**
 * « … a autorisé le dépôt sans personne à l'adresse à Paris (75011) du client
 * « X » » — ou l'a retiré (`a-la-porte.md`, AP-D5). Le client sur son
 * carnet ou le staff : l'auteur de la ligne les distingue.
 */
const deliveryDepositSet: Phrase = (fact) =>
  byActor(
    fact,
    [
      text(
        fact.payload['depositAllowed'] === true
          ? 'a autorisé le dépôt sans personne '
          : 'a retiré le dépôt sans personne ',
      ),
      ...deliveryAddress(fact.payload, true),
      text(' '),
      ...client(fact, 'of'),
    ],
    ['subjectLabel', 'depositAllowed', ...ADDRESS_KEYS],
  );

/**
 * « en retrait à « Boutique Oberkampf » » — le point sous son nom figé
 * (décision de Hugo du 2026-10-30, §7 du plan des phrases). Une ligne d'avant,
 * ou un point que l'annuaire ne nommait plus, dit « en retrait » sans lieu :
 * l'id reste au détail, et jamais « au laboratoire », qui était faux.
 */
function inPickup(p: Payload): { readonly segments: Segment[]; readonly consumed: string[] } {
  const cited = p['pickupAddress'];
  if (citedName(cited) === null) {
    return { segments: [text('en retrait')], consumed: [] };
  }
  return {
    segments: [text('en retrait à '), ...cite({ ...PICKUP_POINT, the: '' }, cited)],
    consumed: ['pickupAddress'],
  };
}

/** « en retrait à « X » », ou « en livraison par coursier » — le mode et, en retrait, le lieu. */
function inMethod(
  p: Payload,
  method: unknown,
): { readonly segments: Segment[]; readonly consumed: string[] } {
  if (method === 'pickup') {
    return inPickup(p);
  }
  return {
    segments: [text('en '), valueIn(FULFILLMENT_METHOD, method, { inSentence: true })],
    consumed: [],
  };
}

/**
 * « … a réglé le client « X » en livraison par coursier par défaut, à Paris
 * (75011), signature exigée », ou « … en retrait à « Boutique Oberkampf » par
 * défaut ».
 */
const fulfillmentPreferenceSet: Phrase = (fact) => {
  const p = fact.payload;
  const method = optional(p['method']);
  if (method === null) {
    return byActor(
      fact,
      [text('a retiré le mode d’acheminement par défaut '), ...client(fact, 'of')],
      ['subjectLabel', 'method'],
    );
  }
  const delivery = method === 'delivery';
  const cited = recordOf(p['deliveryAddress']);
  const place = placeOf(cited);
  const signature = p['signatureRequired'];
  const signs = delivery && typeof signature === 'boolean';
  const how = inMethod(p, method);
  return byActor(
    fact,
    [
      text('a réglé '),
      ...client(fact, 'the'),
      text(' '),
      ...how.segments,
      text(' par défaut'),
      ...(delivery && place !== null ? [text(', à '), name(place)] : []),
      ...(signs ? [text(signature ? ', signature exigée' : ', sans signature')] : []),
    ],
    [
      'subjectLabel',
      'method',
      ...how.consumed,
      ...(delivery && place !== null ? ['deliveryAddress'] : []),
      ...(signs ? ['signatureRequired'] : []),
    ],
  );
};

/** « … a ajouté le contact Jean Dupont au client « X », rôle : administrateur ». */
function onContact(verb: string, form: ClientCase): Phrase {
  return (fact) =>
    byActor(
      fact,
      [
        text(`${verb} `),
        ...contactOf(fact.payload),
        text(' '),
        ...client(fact, form),
        ...roleOf(fact.payload['role']),
      ],
      ['subjectLabel', ...CONTACT_KEYS],
    );
}

/** « … a ouvert à Jean Dupont un accès à l'espace du client « X », rôle : administrateur ». */
const accessOpened: Phrase = (fact) => {
  const p = fact.payload;
  return byActor(
    fact,
    [
      text('a ouvert à '),
      ...citePerson(p['person'] ?? p['userId']),
      text(' un accès à l’espace '),
      ...client(fact, 'of'),
      ...roleOf(p['role']),
    ],
    ['subjectLabel', 'person', 'userId', 'role'],
  );
};

/**
 * « … a déposé le RIB du client « X » : …1234 (Café SARL) », ou « … a changé
 * le RIB du client « X » de …1111 (A) à …2222 (B) ». `via` redit l'auteur.
 */
const bankAccountChanged: Phrase = (fact) => {
  const p = fact.payload;
  const first = recordOf(p['before']) === null;
  return byActor(
    fact,
    first
      ? [text('a déposé le RIB '), ...client(fact, 'of'), text(' : '), ...ribOf(p['after'])]
      : [
          text('a changé le RIB '),
          ...client(fact, 'of'),
          text(' '),
          ...fromTo(ribOf(p['before']), ribOf(p['after'])),
        ],
    ['subjectLabel', 'before', 'after', 'via'],
  );
};

/**
 * « … a modifié les notes du commercial du client « X » : note ajoutée ».
 *
 * Le fait ne porte AUCUN contenu — ni titre, ni description, ni photo — et la
 * phrase n'en invente pas : une note supprimée définitivement ne doit rester
 * lisible nulle part, journal compris (`documentation/comptes-client/notes-du-commercial.md`).
 * Le geste se dit par le seul dictionnaire des valeurs (`CLIENT_NOTE_ACTION`) ;
 * un geste qu'il ne connaît pas n'est pas un mot : la phrase se tait sur lui,
 * et reste vraie.
 */
/**
 * Une case du réglage de la référence de commande : « oui », « non », ou
 * « comme le principal » quand elle vaut `null` — un site sans valeur propre
 * suit la case « concerne aussi ses sites » de son principal.
 */
function scopeAnswer(raw: unknown): string {
  if (raw === true) {
    return 'oui';
  }
  return raw === false ? 'non' : 'comme le principal';
}

/**
 * « Colette M. a réglé « donne une référence de commande » du Café des
 * Halles : oui, ses sites aussi ; Chalet B : comme le principal » — la case de
 * la société, l'héritage, puis chaque dérogation de site que le geste change.
 */
const externalOrderNumberSet: Phrase = (fact) => {
  const overrides = entries(fact.payload['siteOverrides']).flatMap((override) => {
    const site = nameOf(override['company']);
    return site === null
      ? []
      : [text(' ; '), name(site), text(' : '), value(scopeAnswer(override['enabled']))];
  });
  return byActor(
    fact,
    [
      text('a réglé « donne une référence de commande » '),
      ...client(fact, 'of'),
      text(' : '),
      value(scopeAnswer(fact.payload['own'])),
      ...(fact.payload['sitesInherit'] === true ? [text(', ses sites aussi')] : []),
      ...overrides,
    ],
    ['subjectLabel', 'own', 'sitesInherit', 'siteOverrides'],
  );
};

/**
 * « Colette M. a permis au client « Café des Halles » de demander une facture à
 * part au panier » — ou « a retiré au client … la demande de facture à part ».
 */
const separateInvoiceChoiceSet: Phrase = (fact) => {
  const enabled = fact.payload['enabled'] === true;
  return byActor(
    fact,
    [
      text(enabled ? 'a permis ' : 'a retiré '),
      ...client(fact, 'to'),
      text(
        enabled
          ? ' de demander une facture à part au panier'
          : ' la demande de facture à part au panier',
      ),
    ],
    ['subjectLabel', 'enabled'],
  );
};

const clientNoteEdited: Phrase = (fact) => {
  const known = labelIn(CLIENT_NOTE_ACTION, fact.payload['action']) !== null;
  return byActor(
    fact,
    [
      text('a modifié les notes du commercial '),
      ...client(fact, 'of'),
      ...(known
        ? [text(' : '), valueIn(CLIENT_NOTE_ACTION, fact.payload['action'], { inSentence: true })]
        : []),
    ],
    ['subjectLabel', 'companyId', ...(known ? ['action'] : [])],
  );
};

// ─── La personne ────────────────────────────────────────────────────────────

/** « … a modifié son profil : prénom, téléphone » — la personne elle-même, jamais les valeurs. */
const profileUpdated: Phrase = (fact) => {
  const fields = strings(fact.payload['fields']);
  return byActor(
    fact,
    [text(`a modifié son profil${fields.length === 0 ? '' : ` : ${fieldList(fields)}`}`)],
    ['fields', ...selfLabel(fact)],
  );
};

/**
 * « … a ajouté Google à ses méthodes de connexion » — jamais le `sub` : la
 * charge n'en porte pas, et c'est ce qui la distingue de ce que six
 * déploiements ont sorti du journal.
 */
function loginMethod(verb: string): Phrase {
  return (fact) =>
    byActor(
      fact,
      [
        text(`${verb} `),
        valueIn(LOGIN_PROVIDER, fact.payload['provider'], { inSentence: true }),
        text(' à ses méthodes de connexion'),
      ],
      ['provider', 'connection', 'linkedVia', ...selfLabel(fact)],
    );
}

// ─── Les paniers récurrents ─────────────────────────────────────────────────

/** « … a mis en pause un panier récurrent », « … a réactivé un panier récurrent ». */
const subscriptionStatusChanged: Phrase = (fact) => {
  const after = fact.payload['after'];
  if (after === 'paused' || after === 'active') {
    return byActor(
      fact,
      [
        text(
          after === 'paused'
            ? 'a mis en pause un panier récurrent'
            : 'a réactivé un panier récurrent',
        ),
      ],
      ['before', 'after'],
    );
  }
  return byActor(fact, [text('a changé l’état d’un panier récurrent')], []);
};

/**
 * « … a sauté l'échéance du 19 septembre 2026 d'un panier récurrent », ou
 * « … a modifié l'échéance … » — les lignes restent au détail.
 */
const occurrenceOverridden: Phrase = (fact) => {
  const after = recordOf(fact.payload['after']);
  const skipped = after?.['skipped'] === true;
  const bare = skipped && entries(after?.['lines']).length === 0;
  return byActor(
    fact,
    [
      text(skipped ? 'a sauté l’échéance du ' : 'a modifié l’échéance du '),
      inUnit('day', fact.payload['date']),
      text(' d’un panier récurrent'),
    ],
    ['date', ...(bare ? ['after'] : [])],
  );
};

/**
 * « … a supprimé un panier récurrent (chaque semaine, livraison par coursier) »,
 * ou « (…, en retrait à « Boutique Oberkampf ») ».
 */
const subscriptionDeleted: Phrase = (fact) => {
  const method = fact.payload['fulfillmentMethod'];
  const pickup = method === 'pickup' ? inPickup(fact.payload) : null;
  return byActor(
    fact,
    [
      text('a supprimé un panier récurrent ('),
      valueIn(RECURRENCE, fact.payload['recurrence'], { inSentence: true }),
      text(', '),
      ...(pickup?.segments ?? [valueIn(FULFILLMENT_METHOD, method, { inSentence: true })]),
      text(')'),
    ],
    ['recurrence', 'fulfillmentMethod', ...(pickup?.consumed ?? [])],
  );
};

// ─── L'accès aux fonctionnalités ────────────────────────────────────────────

/** « « Boutique » », ou « une fonctionnalité (identifiant shop) » sur une ligne sans nom. */
function feature(fact: PhraseFact): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null
    ? [text(`une fonctionnalité (identifiant ${fact.subjectId})`)]
    : [text('« '), subject(fact, label), text(' »')];
}

/** Le mot d'un niveau, pour la fonctionnalité de la ligne (« Fermée », « Masqué »). */
function level(fact: PhraseFact, raw: unknown): Segment {
  const said = optional(raw) ?? '—';
  return value(journalLevelLabel(fact.subjectId, said));
}

/** « … a passé « Boutique » de Commander à Fermée ». */
const overrideSet: Phrase = (fact) => {
  const p = fact.payload;
  const previous = optional(p['previousValue']);
  return byActor(
    fact,
    [
      text('a passé '),
      ...feature(fact),
      text(' '),
      ...(previous === null
        ? [text('à '), level(fact, p['value']), text(', à la place du réglage par défaut')]
        : fromTo([level(fact, previous)], [level(fact, p['value'])])),
    ],
    ['subjectLabel', 'value', 'previousValue'],
  );
};

/**
 * « … a ouvert « Boutique » à une adresse exemptée ». L'adresse reste au détail,
 * telle que la charge la porte : c'est la seule mémoire de ce que l'exemption
 * ouvrait (sujet mis de côté, `todo-derogations-d-acces.md`).
 */
function exemption(verb: string, end: string): Phrase {
  return (fact) => byActor(fact, [text(`${verb} `), ...feature(fact), text(end)], ['subjectLabel']);
}

/** La société exemptée, citée de son nom figé à l'ajout. */
const EXEMPTED_COMPANY = { the: 'à la société', a: 'à une société' } as const;

/** « … a ouvert « Planificateur de commandes » à la société « Chalet Alpin » ». */
function companyExemption(verb: string, link: string): Phrase {
  return (fact) =>
    byActor(
      fact,
      [
        text(`${verb} `),
        ...feature(fact),
        text(` ${link} `),
        ...cite(EXEMPTED_COMPANY, fact.payload['company']),
      ],
      ['subjectLabel', 'company'],
    );
}

/**
 * « … a noté un contact (Téléphone) le 14 novembre 2026 avec le client « X » ».
 * La note reste au détail : une phrase ne cite pas un texte libre.
 */
const companyContacted = contactPhrase('a noté un contact (', ') le ');

/** « … a annulé un contact (Téléphone) du 14 novembre 2026 … » : il ne compte plus. */
const companyContactWithdrawn = contactPhrase('a annulé un contact (', ') du ');

function contactPhrase(verb: string, link: string): Phrase {
  return (fact) =>
    byActor(
      fact,
      [
        text(verb),
        valueIn(COMPANY_CONTACT_MODE, fact.payload['mode']),
        text(link),
        inUnit('day', fact.payload['date']),
        text(' avec '),
        ...client(fact, 'the'),
      ],
      ['subjectLabel', 'mode', 'date'],
    );
}

/**
 * « … a confié le client « X » à Lou Martin (suivi jusque-là par Ana Martin) »,
 * « … a confié le client « X » à Lou Martin », « … a retiré le suivi du client
 * « X » (suivi jusque-là par Ana Martin) ».
 */
const companyFollowerChanged: Phrase = (fact) => {
  const before = fact.payload['before'];
  const after = fact.payload['after'];
  const head =
    after === null || after === undefined
      ? [text('a retiré le suivi '), ...client(fact, 'of')]
      : [text('a confié '), ...client(fact, 'the'), text(' à '), ...citePerson(after)];
  const previous =
    before === null || before === undefined
      ? []
      : [text(' (suivi jusque-là par '), ...citePerson(before), text(')')];
  return byActor(fact, [...head, ...previous], ['subjectLabel', 'before', 'after']);
};

/**
 * « … a transféré la détention du client « X » à Lou Martin (détenteur
 * jusque-là : Jean Dupont) ».
 * Les personnes par leur nom, jamais par leur adresse : la charge n'en porte pas.
 */
const ownershipTransferred: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a transféré la détention '),
      ...client(fact, 'of'),
      text(' à '),
      ...citePerson(fact.payload['to']),
      text(' (détenteur jusque-là : '),
      ...citePerson(fact.payload['from']),
      text(')'),
    ],
    ['subjectLabel', 'from', 'to'],
  );

export const ACCOUNTS_PHRASES = {
  'company.declared': companyDeclared,
  'company.step_reached': (fact) =>
    byActor(
      fact,
      [
        text('a franchi l’étape « '),
        valueIn(ACTIVATION_STEP, fact.payload['step']),
        text(' » de l’activation '),
        ...client(fact, 'of'),
      ],
      ['subjectLabel', 'step'],
    ),
  'company.activated': companyActivated,
  'company.kbis_certified': kbisCertified,
  'company.kbis_revoked': kbisRevoked,
  'company.kbis_uploaded': kbisUploaded,
  'company.kbis_uploaded_by_staff': kbisUploaded,
  'company.identity_corrected': onClient('a corrigé l’identité légale ', 'of'),
  'company.chorus_routing_recorded': onClient('a relevé la fiche Chorus Pro ', 'of'),
  'company.chorus_service_recorded': onClient('a posé le service Chorus ', 'of'),
  'company.external_order_number_set': externalOrderNumberSet,
  'company.separate_invoice_choice_set': separateInvoiceChoiceSet,
  'company.identity_edited': identityEdited,
  'company.payment_terms_granted': paymentTermsGranted,
  'company.payment_term_requested': paymentTermRequested,
  'company.status_changed': statusChanged,
  'company.direct_debit_blocked': directDebitBlocked,
  'company.direct_debit_unblocked': onClient('a rétabli le prélèvement mensuel ', 'of'),
  'company.in_house_declared': onClient('a marqué « restaurant maison » ', 'the'),
  'company.in_house_withdrawn': onClient('a retiré la nature « restaurant maison » ', 'to'),
  'company.archived': companyArchived,
  'company.unarchived': onClient('a restauré le compte supprimé ', 'of'),
  'company.contacted': companyContacted,
  'company.contact_withdrawn': companyContactWithdrawn,
  'company.follower_changed': companyFollowerChanged,
  'company.billing_address_saved': billingAddressSaved,
  'company.delivery_address_added': onDeliveryAddress('a ajouté', 'to'),
  'company.delivery_address_updated': onDeliveryAddress('a modifié', 'of'),
  'company.delivery_address_removed': onDeliveryAddress('a supprimé', 'of'),
  'company.default_delivery_set': onDeliveryAddress('a fait de', 'of', ' l’adresse par défaut'),
  'company.delivery_procedure_edited': deliveryProcedureEdited,
  'company.delivery_deposit_set': deliveryDepositSet,
  'company.delivery_doorstep_rule_set': deliveryDoorstepRuleSet,
  'company.delivery_crate_set': deliveryCrateSet,
  'company.delivery_address_point_corrected': deliveryAddressPointCorrected,
  'company.delivery_procedure_edited_by_staff': deliveryProcedureEdited,
  'company.fulfillment_preference_set': fulfillmentPreferenceSet,
  'company.contact_added': onContact('a ajouté', 'to'),
  'company.contact_updated': onContact('a modifié', 'of'),
  'company.contact_removed': onContact('a retiré', 'of'),
  'company.primary_contact_changed': onClient('a changé l’interlocuteur principal ', 'of'),
  'company.access_opened': accessOpened,
  'company.ownership_transferred': ownershipTransferred,
  'company.bank_account_changed': bankAccountChanged,
  'company.client_note_edited_by_staff': clientNoteEdited,

  'user.registered': userRegistered,
  'user.profile_updated': profileUpdated,
  'user.identity_linked': loginMethod('a ajouté'),
  'user.identity_revoked': loginMethod('a retiré'),
  // L'invité entre pour la première fois par un autre moyen que celui de son
  // invitation (code e-mail au lieu du lien de mot de passe, 2026-10-09).
  'user.login_method_switched_at_first_entry': (fact) =>
    byActor(
      fact,
      [
        text('est entré pour la première fois, '),
        valueIn(LOGIN_PROVIDER, fact.payload['provider'], { inSentence: true }),
        text(' plutôt que par son invitation'),
      ],
      ['provider', 'connection', ...selfLabel(fact)],
    ),
  // La personne agit sur elle-même : la phrase ne nomme donc pas de tiers, et
  // ne dit RIEN de ce qu'il advient de son mot de passe actuel — rien ne
  // l'atteste chez nous (`le-profil-et-l-ouverture-de-compte-pro.md`, « Le lien de mot de passe »).
  'user.password_reset_requested': (fact) =>
    byActor(fact, [text('a demandé à changer son mot de passe')], selfLabel(fact)),
  // Personne n'a agi : la personne a été refusée à l'entrée (2026-10-10,
  // §8.1 bis). La phrase ne nomme donc pas d'auteur.
  'user.entry_refused_invitation_expired': (fact) =>
    said(
      [
        text('Entrée refusée à '),
        ...person(fact, 'une personne invitée'),
        text(' : son invitation a expiré'),
      ],
      ['subjectLabel'],
    ),
  'user.password_link_issued': (fact) =>
    byActor(
      fact,
      [
        text('a fabriqué un lien de mot de passe pour '),
        ...person(fact, 'une personne'),
        text(', à lui remettre en personne'),
      ],
      ['subjectLabel'],
    ),

  'subscription.created': (fact) =>
    byActor(
      fact,
      [
        text('a ouvert un panier récurrent ('),
        valueIn(RECURRENCE, fact.payload['recurrence'], { inSentence: true }),
        text(')'),
      ],
      ['recurrence', ...selfLabel(fact)],
    ),
  'subscription.status_changed': subscriptionStatusChanged,
  'subscription.occurrence_overridden': occurrenceOverridden,
  'subscription.deleted': subscriptionDeleted,

  'support.requested': (fact) =>
    byActor(
      fact,
      [
        text('a déposé une demande de contact par '),
        valueIn(SUPPORT_CHANNEL, fact.payload['channel'], { inSentence: true }),
        ...forWhom(fact),
      ],
      ['subjectLabel', 'channel'],
    ),
  'support.handled': (fact) =>
    byActor(fact, [text('a traité une demande de contact'), ...forWhom(fact)], ['subjectLabel']),

  'feature_access.override_set': overrideSet,
  'feature_access.override_cleared': (fact) =>
    byActor(
      fact,
      [
        text('a rendu '),
        ...feature(fact),
        text(' à son réglage par défaut (c’était '),
        level(fact, fact.payload['previousValue']),
        text(')'),
      ],
      ['subjectLabel', 'previousValue'],
    ),
  'feature_access.exemption_added': exemption('a ouvert', ' à une adresse exemptée'),
  'feature_access.exemption_removed': exemption('a retiré l’exemption d’une adresse sur', ''),
  'feature_access.company_exemption_added': companyExemption('a ouvert', 'par exemption'),
  'feature_access.company_exemption_removed': companyExemption(
    'a retiré l’exemption de',
    'accordée',
  ),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
