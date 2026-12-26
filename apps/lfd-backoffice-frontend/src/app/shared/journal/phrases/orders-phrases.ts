import { ORDER_OFFER_NATURES } from '@lfd/contracts';
import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { count, optional, recordOf, text as orDash } from '../payload-read';
import {
  byActor,
  cite,
  citePerson,
  countOf,
  fromTo,
  inUnit,
  name,
  said,
  subject,
  subjectLabelOf,
  text,
  value,
  valueIn,
  type Noun,
  type Phrase,
  type PhraseFact,
  type Said,
  type Segment,
} from '../phrase';
import { formatCount, formatUnit } from '../units';
import { DELIVERY_VAT_MODE } from '../values/orders-values';
import { hiddenTotals } from './order-tax-basis';

/**
 * **La vie d'une commande et la journée du fournil** — la passation, le colisage et le
 * retrait, les dérogations d'heure limite et la surtaxe qu'elles déclenchent,
 * le plan d'une journée et le contenant d'un article (lot D).
 */

/**
 * Qui a fait le geste d'une commande, quand la charge cite la fiche staff
 * (`readyBy`, `handedOverBy`) : son nom du moment (lot B) en sujet de la
 * phrase. Les lignes d'avant ne la citent que par son identifiant — et c'est
 * alors **l'auteur de la ligne** qui la nomme : le fait s'écrit dans le
 * contexte de la requête du geste. L'identifiant nu reste au détail
 * (« (identifiant …) ») : c'est lui qui départage le cas du rescan, où l'auteur
 * n'est pas celui qui a colisé.
 */
function staffGesture(
  fact: PhraseFact,
  byKey: string,
  rest: readonly Segment[],
  consumed: readonly string[],
): Said {
  const cited = recordOf(fact.payload[byKey]);
  const by = cited === null ? null : optional(cited['name']);
  if (by !== null) {
    return said([name(by), ...rest], [...consumed, byKey]);
  }
  return { ...said([text(fact.actor), ...rest], consumed), namesActor: true };
}

/**
 * Le colisage : « Cécile Martin a déclaré la commande ORD-142 prête ».
 *
 * Le fait part de la fermeture AU COLISAGE (`POST
 * admin/packing/:date/orders/:orderId/close` → `packing.order_packed` dans la
 * boîte d'envoi → `OnPackingOrderPacked` → `MarkOrderReadyCommand` →
 * `OrderReadyEvent` → `OnOrderReady`) : hors de la requête du geste, livré par
 * le relais. La phrase nomme donc `readyBy` — la fiche qui a fermé, portée par
 * le fait —, et ne retombe sur l'auteur de la ligne que pour une ligne d'avant
 * qui ne la cite pas. Une réannonce (fermer un bac déjà fermé) n'écrit aucune
 * ligne : le commerce ne fait rien sur une commande déjà prête (vérifié le
 * 2026-10-05 ; l'ancienne route `…/sheets/:reference/packed` est retirée, K3c).
 */
function orderReady(fact: PhraseFact): Said {
  return staffGesture(
    fact,
    'readyBy',
    [text(' a déclaré la commande '), name(orDash(fact.payload['orderNumber'])), text(' prête')],
    ['orderNumber'],
  );
}

/** « Cécile Martin a déclaré la commande ORD-142 non retirée » : le client n'est pas venu. */
function orderNoShow(fact: PhraseFact): Said {
  return staffGesture(
    fact,
    'noShowBy',
    [
      text(' a déclaré la commande '),
      name(orDash(fact.payload['orderNumber'])),
      text(' non retirée'),
    ],
    ['orderNumber'],
  );
}

/** « Vérifier » une commande qu'un client pro a passée seul (plan du visa). */
function orderReviewed(fact: PhraseFact): Said {
  return staffGesture(
    fact,
    'reviewedBy',
    [text(' a vérifié la commande '), name(orDash(fact.payload['orderNumber']))],
    ['orderNumber'],
  );
}

/** Retirer la vérification — à la main, ou remplacée sur une commande révisée depuis. */
function orderReviewWithdrawn(fact: PhraseFact): Said {
  return staffGesture(
    fact,
    'withdrawnBy',
    [text(' a retiré la vérification de la commande '), name(orDash(fact.payload['orderNumber']))],
    ['orderNumber'],
  );
}

/** Comment le retrait a été validé, en fin de phrase ; une valeur inconnue reste au détail. */
const HANDOVER_HOW: Readonly<Record<string, string>> = {
  scan: ' en scannant le QR du client',
  manual: ' à la main, sans le QR',
  // Plan « À la porte », AP-D8 : lu avant que personne ne l'écrive.
  deposit: ' en la déposant sans personne, photo à l’appui',
};

/**
 * Le retrait : « Cécile Martin a validé le retrait de la commande ORD-142 en
 * scannant le QR du client ». Mêmes règles d'auteur que le colisage : le fait
 * s'écrit dans la requête qui confirme le retrait (`ConfirmHandoverHandler` →
 * `OrderHandedOverEvent` du retrait → `MarkOrderFulfilledCommand` →
 * `OrderHandedOverEvent` du commerce → `OnOrderHandedOver` du journal, tout en
 * processus ; lu le 2026-09-19).
 * « Retrait » et non « remise » : ce mot-là est réservé à la réduction de prix
 * (CLAUDE.md racine, §8).
 */
function orderHandedOver(fact: PhraseFact): Said {
  const via = optional(fact.payload['via']);
  const how = via !== null && Object.hasOwn(HANDOVER_HOW, via) ? HANDOVER_HOW[via] : undefined;
  return staffGesture(
    fact,
    'handedOverBy',
    [
      text(' a validé le retrait de la commande '),
      name(orDash(fact.payload['orderNumber'])),
      ...(how === undefined ? [] : [text(how)]),
    ],
    how === undefined ? ['orderNumber'] : ['orderNumber', 'via'],
  );
}

/**
 * L'annulation par l'équipe : « Cécile Martin a annulé la commande ORD-142 ».
 * Le fait s'écrit HORS de la requête (abonné durable `OnOrderCancelled`) :
 * la phrase nomme donc `cancelledBy`, et ne retombe sur l'auteur de la ligne
 * que pour une fiche que l'annuaire ne nommait pas. Le motif, le régime et le
 * bon rendu restent au détail (doc `annulation-par-le-staff.md`, C3.5).
 */
function orderCancelled(fact: PhraseFact): Said {
  const kind = fact.payload['cancelledByKind'];
  if (kind === 'customer' || kind === 'guest') {
    return customerCancelled(fact, kind);
  }
  return staffGesture(
    fact,
    'cancelledBy',
    [
      text(' a annulé la commande '),
      name(orDash(fact.payload['orderNumber'])),
      ...afterThePlan(fact),
    ],
    ['orderNumber', 'afterInscription'],
  );
}

/**
 * « … après l'arrêt du plan » (plan A1, lot A1.3) : la commande était déjà
 * inscrite au compte à produire, et les ateliers l'ont retirée. Rien sur un
 * fait d'avant, qui n'a pas la clé, ni sur une annulation d'avant l'arrêt.
 */
function afterThePlan(fact: PhraseFact): Segment[] {
  return fact.payload['afterInscription'] === true ? [text(' après l’arrêt du plan')] : [];
}

/**
 * La modification d'une commande (plan de modification, M1) : « Marie D. a
 * modifié la commande ORD-7 », ou « Jean D. a modifié sa commande ORD-7 »
 * quand c'est le client. Ce qui a changé et les deux totaux restent au détail.
 */
function orderRevised(fact: PhraseFact): Said {
  const totals = hiddenTotals(
    fact.payload,
    ['totalBeforeCents', 'totalAfterCents'],
    ['pretaxBeforeCents', 'pretaxAfterCents'],
  );
  const number = name(orDash(fact.payload['orderNumber']));
  if (fact.payload['revisedBy'] === null) {
    return said(
      [
        ...citePerson(fact.payload['revisedByCustomer'], 'Un client'),
        text(' a modifié sa commande '),
        number,
      ],
      ['orderNumber', 'revisedBy', 'revisedByCustomer', ...totals],
    );
  }
  return staffGesture(
    fact,
    'revisedBy',
    [text(' a modifié la commande '), number],
    ['orderNumber', ...totals],
  );
}

/**
 * « n° 1300012345 · service SRV-01 » — un engagement budgétaire, avant ou
 * après ; « aucun » quand la commande n'en portait pas (`null`, ou deux
 * textes vides).
 */
function commitmentTerms(raw: unknown): Segment[] {
  const commitment = recordOf(raw);
  const number = commitment === null ? null : optional(commitment['number']);
  const serviceCode = commitment === null ? null : optional(commitment['serviceCode']);
  const parts: Segment[][] = [
    ...(number === null ? [] : [[text('n° '), value(number)]]),
    ...(serviceCode === null ? [] : [[text('service '), value(serviceCode)]]),
  ];
  if (parts.length === 0) {
    return [text('aucun')];
  }
  return parts.flatMap((part, index) => (index === 0 ? part : [text(' · '), ...part]));
}

/**
 * L'engagement budgétaire corrigé par l'équipe (plan clients publics, E3′) :
 * « Marie D. a corrigé l'engagement de la commande ORD-7 : de n° … à n° … ».
 */
function orderBudgetCommitmentCorrected(fact: PhraseFact): Said {
  return staffGesture(
    fact,
    'correctedBy',
    [
      text(' a corrigé l’engagement de la commande '),
      name(orDash(fact.payload['orderNumber'])),
      text(' : '),
      ...fromTo(commitmentTerms(fact.payload['before']), commitmentTerms(fact.payload['after'])),
    ],
    ['orderNumber', 'before', 'after'],
  );
}

/** « Marie D. a choisi de facturer à part la commande ORD-7 », ou l'inverse. */
function orderInvoiceSeparationChanged(fact: PhraseFact): Said {
  const number = name(orDash(fact.payload['orderNumber']));
  return staffGesture(
    fact,
    'changedBy',
    fact.payload['separate'] === true
      ? [text(' a choisi de facturer à part la commande '), number]
      : [text(' a remis sur la facture habituelle la commande '), number],
    ['orderNumber', 'separate'],
  );
}

/** « PO-778 », ou « aucune » quand la commande n'en portait pas. */
function externalNumberOf(raw: unknown): Segment[] {
  const number = optional(raw);
  return number === null ? [text('aucune')] : [value(number)];
}

/**
 * La référence de commande donnée par le client, corrigée (plan du numéro de
 * commande externe, § 3) : « Marie D. a corrigé la réf. de commande du client
 * sur la commande ORD-7 : de aucune à PO-778 », ou « Jean D. a corrigé la
 * référence de sa commande ORD-7 : … » quand c'est le client.
 */
function orderExternalNumberCorrected(fact: PhraseFact): Said {
  const number = name(orDash(fact.payload['orderNumber']));
  const change = fromTo(
    externalNumberOf(fact.payload['before']),
    externalNumberOf(fact.payload['after']),
  );
  if (fact.payload['correctedBy'] === null) {
    return said(
      [
        ...citePerson(fact.payload['correctedByCustomer'], 'Un client'),
        text(' a corrigé la référence de sa commande '),
        number,
        text(' : '),
        ...change,
      ],
      ['orderNumber', 'correctedBy', 'correctedByCustomer', 'before', 'after'],
    );
  }
  return staffGesture(
    fact,
    'correctedBy',
    [
      text(' a corrigé la réf. de commande du client sur la commande '),
      number,
      text(' : '),
      ...change,
    ],
    ['orderNumber', 'before', 'after'],
  );
}

/** « une dégustation », « un geste commercial »… — `null` hors du registre. */
function offerNatureOf(raw: unknown): string | null {
  const known = ORDER_OFFER_NATURES.find((nature) => nature.key === raw);
  return known === undefined ? null : known.label.toLowerCase();
}

/**
 * La commande offerte (plan de la commande offerte, O-8) : « Marie D. a
 * offert la commande ORD-7 (dégustation), d'une valeur de 42,00 € TTC ».
 */
function orderOffered(fact: PhraseFact): Said {
  const nature = offerNatureOf(fact.payload['nature']);
  return staffGesture(
    fact,
    'offeredBy',
    [
      text(' a offert la commande '),
      name(orDash(fact.payload['orderNumber'])),
      ...(nature === null ? [] : [text(` (${nature})`)]),
      text(', d’une valeur de '),
      inUnit('cents', fact.payload['offeredTotalCents']),
      text(' TTC'),
    ],
    ['orderNumber', ...(nature === null ? [] : ['nature']), 'offeredTotalCents'],
  );
}

/**
 * La valeur d'une commande offerte, revue par une modification : « La valeur
 * offerte de la commande ORD-7 est maintenant de 51,00 € TTC ».
 */
function orderOfferRevalued(fact: PhraseFact): Said {
  return said(
    [
      text('La valeur offerte de la commande '),
      name(orDash(fact.payload['orderNumber'])),
      text(' est maintenant de '),
      inUnit('cents', fact.payload['offeredTotalCents']),
      text(' TTC'),
    ],
    ['orderNumber', 'offeredTotalCents'],
  );
}

/**
 * Le départ incomplet décidé (plan E6c2, § 5) : « Marie D. a décidé d’un
 * départ incomplet pour la commande ORD-7 ». Ce qui part et le sort du reste
 * restent au détail.
 */
function orderShortfallDecided(fact: PhraseFact): Said {
  return staffGesture(
    fact,
    'decidedBy',
    [
      text(' a décidé d’un départ incomplet pour la commande '),
      name(orDash(fact.payload['orderNumber'])),
    ],
    ['orderNumber'],
  );
}

/**
 * L'annulation par le CLIENT (lot C6) : « Jean D. a annulé sa commande ORD-7 »,
 * ou « Un client invité a annulé sa commande ORD-7 ». `cancelledBy` est `null`
 * dans ce cas ; le motif choisi et le délai appliqué restent au détail.
 */
function customerCancelled(fact: PhraseFact, kind: 'customer' | 'guest'): Said {
  const who =
    kind === 'guest'
      ? [text('Un client invité')]
      : citePerson(fact.payload['cancelledByCustomer'], 'Un client');
  const principal = fact.payload['cancelledFromPrincipal'];
  return said(
    [
      ...who,
      ...(principal === undefined || principal === null
        ? []
        : [text(', du '), ...cite(FROM_PRINCIPAL, principal), text(',')]),
      text(' a annulé '),
      text(principal === undefined || principal === null ? 'sa commande ' : 'la commande '),
      name(orDash(fact.payload['orderNumber'])),
      ...afterThePlan(fact),
    ],
    [
      'orderNumber',
      'afterInscription',
      'cancelledBy',
      'cancelledByKind',
      'cancelledByCustomer',
      'cancelledFromPrincipal',
    ],
  );
}

/**
 * Le compte principal dont l'auteur de l'annulation est membre, sans l'être
 * du site (`cancelledFromPrincipal`, lot C1 des sous-comptes, §7.9 de
 * `commandes-des-sites.md`) : « Jean D., du compte principal « Groupe X »,
 * a annulé la commande ORD-7 ». Absent d'une annulation par un membre du site.
 */
const FROM_PRINCIPAL: Noun = { the: 'compte principal', a: 'compte principal' };

/** Le client d'une dérogation : nommé depuis le lot B, par son seul id avant. */
const TO_CLIENT: Noun = { the: 'au client', a: 'à un client' };

/** « au client « Café des Halles » pour le 19 septembre 2026 » — la forme courante ou d'avant. */
function waiverTarget(fact: PhraseFact): Segment[] {
  const day = fact.payload['fulfillmentDate'];
  return [
    text(' '),
    ...cite(TO_CLIENT, fact.payload['company'] ?? fact.payload['companyId']),
    ...(typeof day === 'string' ? [text(' pour le '), inUnit('day', day)] : []),
  ];
}

/** Ce qu'une dérogation dit toujours : le client (nommé ou non) et la journée. Le motif reste au détail. */
const WAIVER_CONSUMED = ['company', 'companyId', 'fulfillmentDate'];

/**
 * « 5,00 € HT (TVA 20 %) », « 10 % du sous-total (TVA 20 %) » — un réglage de
 * surtaxe, comme la page du réglage le récapitule. Le montant fixe est en
 * centimes **HT** (`cartAdjustmentSchema`, `@lfd/contracts`).
 */
function lateFeeTerms(raw: unknown): Segment[] {
  const setting = recordOf(raw);
  const fee = recordOf(setting?.['fee']);
  const bp = count(fee?.['bp']);
  const cents = count(fee?.['cents']);
  const amount =
    bp !== null
      ? [inUnit('basisPoints', bp), text(' du sous-total')]
      : cents !== null
        ? [inUnit('cents', cents), text(' HT')]
        : [value('—')];
  const vat = setting?.['vatRatePercent'];
  return [
    ...amount,
    ...(typeof vat === 'number' ? [text(' (TVA '), inUnit('percent', vat), text(')')] : []),
  ];
}

/**
 * « 12 unités par plaque » — un contenant, tel que la fiche d'atelier l'annonce
 * au four. Le pluriel ne s'ajoute que s'il ne se devine pas (« tourneau »,
 * « tourneaux ») : c'est le seul cas où il apprend quelque chose.
 */
function containerTerms(raw: unknown): Segment[] {
  const rule = recordOf(raw);
  const units = count(rule?.['unitsPerContainer']);
  const singular = optional(rule?.['singular']);
  const plural = optional(rule?.['plural']);
  if (units === null || singular === null) {
    return [value('—')];
  }
  const irregular = plural !== null && plural !== `${singular}s`;
  return [
    value(formatCount(units, 'unité', 'unités')),
    text(` par ${singular}${irregular ? ` (au pluriel « ${plural} »)` : ''}`),
  ];
}

/**
 * L'article d'un contenant, par son SKU : la production ne lit pas le
 * référentiel, le SKU est le nom le plus lisible qu'elle connaisse. Il est
 * aussi l'identifiant du sujet (`subjectId`), ce qui nomme les lignes d'avant
 * le lot B, sans `subjectLabel`.
 */
function containerArticle(fact: PhraseFact): Segment[] {
  const sku = subjectLabelOf(fact) ?? optional(fact.subjectId);
  return sku === null ? [text('d’un article')] : [text('de l’article '), subject(fact, sku)];
}

/**
 * « du 19 septembre 2026 » — la journée par sa date de service. Le libellé
 * (`subjectLabel`) EST cette date en ISO : le dire tel quel afficherait
 * `2026-09-19`.
 */
function serviceDay(fact: PhraseFact): Segment[] {
  const day = optional(fact.payload['serviceDay']) ?? subjectLabelOf(fact);
  const formatted = day === null ? null : formatUnit('day', day);
  return formatted === null ? [text('d’une journée')] : [text('du '), subject(fact, formatted)];
}

/**
 * « Le plan du 7 octobre 2026 a été arrêté automatiquement : 3 commandes
 * inscrites » — l'arrêt du tour automatique (`automatic: true`, plan
 * `fournil/arret-du-plan.md`, S7). L'auteur est le système, sans nom :
 * la phrase dit le geste, pas « Le système a arrêté ».
 */
const productionDayClosed: Phrase = (fact) => {
  if (fact.payload['automatic'] !== true) {
    return productionDay('a arrêté', 'commande inscrite', 'commandes inscrites')(fact);
  }
  const absorbed = countOf(fact.payload['absorbed'], 'commande inscrite', 'commandes inscrites');
  return {
    ...said(
      [
        text('Le plan '),
        ...serviceDay(fact),
        text(' a été arrêté automatiquement'),
        ...(absorbed === null ? [] : [text(' : '), absorbed]),
      ],
      ['subjectLabel', 'serviceDay', 'absorbed', 'automatic'],
    ),
    namesActor: true,
  };
};

function productionDay(verb: string, singular: string, plural: string): Phrase {
  return (fact) => {
    const absorbed = countOf(fact.payload['absorbed'], singular, plural);
    return byActor(
      fact,
      [
        text(`${verb} le plan `),
        ...serviceDay(fact),
        ...(absorbed === null ? [] : [text(' : '), absorbed]),
      ],
      ['subjectLabel', 'serviceDay', 'absorbed'],
    );
  };
}

/**
 * « Marie Dupont a lancé le réassort « Vitrine du midi » pour Le Village au
 * plan du 22 octobre 2026 » (R4a) — et, quand la journée n'était pas
 * arrêtée, « ; le plan s'ouvre avec ce seul réassort ».
 */
const resupplyLaunched: Phrase = (fact) => {
  const resupplyName = optional(fact.payload['resupplyName']);
  const site = optional(fact.payload['siteLabel']);
  return byActor(
    fact,
    [
      text('a lancé le réassort '),
      ...(resupplyName === null ? [] : [name(resupplyName), text(' ')]),
      ...(site === null ? [] : [text('pour '), name(site), text(' ')]),
      text('au plan '),
      ...serviceDay(fact),
      ...(fact.payload['openedPlan'] === true
        ? [text(' ; le plan s’ouvre avec ce seul réassort')]
        : []),
    ],
    ['subjectLabel', 'serviceDay', 'resupplyId', 'resupplyName', 'siteLabel', 'openedPlan'],
  );
};

/**
 * « Jean Dupont a passé la commande ORD-142 » — le NUMÉRO, jamais
 * l'identifiant : c'est par lui qu'on retrouve une commande. Le sujet de la
 * ligne est le client qui l'a passée (`customerLabel` au catalogue) : quand
 * c'est l'auteur lui-même, la phrase ne le répète pas ; quand l'équipe commande
 * pour lui, « … pour Jean Dupont ».
 */
const orderPlaced: Phrase = (fact) => {
  const client = subjectLabelOf(fact);
  return byActor(
    fact,
    [
      text('a passé la commande '),
      name(orDash(fact.payload['orderNumber'])),
      ...(client === null || client === fact.actor ? [] : [text(' pour '), subject(fact, client)]),
    ],
    [
      'subjectLabel',
      'orderNumber',
      ...hiddenTotals(fact.payload, ['totalCents'], ['totalPretaxCents']),
    ],
  );
};

/** Ce que devient la commande après l'abandon ; une valeur inconnue reste au détail. */
const ABANDON_OUTCOMES: Readonly<Record<string, string>> = {
  cancelled: ' : elle est annulée',
  failed: ' : elle reste à régler',
};

/**
 * L'abandon du règlement : « Léa Martin a abandonné le règlement de la
 * commande ORD-142 : elle est annulée ». L'auteur est le client lui-même —
 * seul celui qui a passé la commande peut l'abandonner.
 */
const orderAbandoned: Phrase = (fact) => {
  const raw = optional(fact.payload['outcome']);
  const outcome =
    raw !== null && Object.hasOwn(ABANDON_OUTCOMES, raw) ? ABANDON_OUTCOMES[raw] : undefined;
  return byActor(
    fact,
    [
      text('a abandonné le règlement de la commande '),
      name(orDash(fact.payload['orderNumber'])),
      ...(outcome === undefined ? [] : [text(outcome)]),
    ],
    outcome === undefined
      ? ['subjectLabel', 'orderNumber']
      : ['subjectLabel', 'orderNumber', 'outcome'],
  );
};

/** « le véhicule « Kangoo blanc » (AB-123-CD) » — le nom du moment, puis la plaque. */
function vehicle(fact: PhraseFact): Segment[] {
  const label = subjectLabelOf(fact);
  const plate = optional(fact.payload['plate']);
  return [
    ...(label === null
      ? [text('un véhicule')]
      : [text('le véhicule « '), subject(fact, label), text(' »')]),
    ...(plate === null ? [] : [text(' ('), value(plate), text(')')]),
  ];
}

/** « Kangoo blanc (AB-123-CD) » — une identité de véhicule, avant ou après. */
function vehicleIdentity(raw: unknown): Segment[] {
  const identity = recordOf(raw);
  return [
    value(orDash(identity?.['name'])),
    text(' ('),
    value(orDash(identity?.['plate'])),
    text(')'),
  ];
}

/** Un geste nommé sur un véhicule : « a retiré le véhicule « … » (…) de la flotte ». */
function onVehicle(verb: string, tail = ''): Phrase {
  return (fact) =>
    byActor(
      fact,
      [text(`${verb} `), ...vehicle(fact), ...(tail === '' ? [] : [text(tail)])],
      // Le chargement, les passages de roue (G4), le froid, l'énergie et les zones
      // autorisées (2026-10-06) sont LUS et tus : la phrase dit quel véhicule, la
      // fiche dit comment il est équipé. Les taire sans les déclarer faisait
      // rougir la clôture du journal.
      [
        'subjectLabel',
        'plate',
        'cargo',
        'wheelArches',
        'refrigeration',
        'energy',
        'allowedZoneIds',
      ],
    );
}

/** Un point de retrait cité — aussi par les phrases des comptes et des paniers. */
export const PICKUP_POINT: Noun = { the: 'le point de retrait', a: 'un point de retrait' };

export const ORDERS_PHRASES = {
  'order.placed': orderPlaced,
  'order.ready': orderReady,
  'order.abandoned': orderAbandoned,
  'order.cancelled': orderCancelled,
  'order.revised': orderRevised,
  'order.budget_commitment_corrected': orderBudgetCommitmentCorrected,
  'order.external_number_corrected': orderExternalNumberCorrected,
  'order.invoice_separation_changed': orderInvoiceSeparationChanged,
  'order.offered': orderOffered,
  'order.offer_revalued': orderOfferRevalued,
  'order.shortfall_decided': orderShortfallDecided,
  'order.handed_over': orderHandedOver,
  'order.no_show': orderNoShow,
  'order.reviewed': orderReviewed,
  'order.review_withdrawn': orderReviewWithdrawn,

  'order_cutoff_waiver.granted': (fact) =>
    byActor(
      fact,
      [text('a accordé une dérogation à l’heure limite'), ...waiverTarget(fact)],
      WAIVER_CONSUMED,
    ),
  'order_cutoff_waiver.revoked': (fact) =>
    byActor(
      fact,
      [text('a retiré la dérogation à l’heure limite accordée'), ...waiverTarget(fact)],
      WAIVER_CONSUMED,
    ),

  'order_late_fee.set': (fact) => {
    const before = fact.payload['before'];
    const after = lateFeeTerms(fact.payload['after']);
    return byActor(
      fact,
      recordOf(before) === null
        ? [text('a posé la surtaxe de retard : '), ...after]
        : [text('a passé la surtaxe de retard '), ...fromTo(lateFeeTerms(before), after)],
      ['before', 'after'],
    );
  },
  'order_late_fee.cleared': (fact) =>
    byActor(
      fact,
      [
        text('a retiré la surtaxe de retard, qui était de '),
        ...lateFeeTerms(fact.payload['before']),
        text(' : les dérogations ne coûtent plus rien'),
      ],
      ['before'],
    ),

  // Un fait du réglage retiré : la livraison suit toujours le prorata depuis le
  // 2026-11-19, et ces faits ne se lisent plus que dans l'historique. `before`
  // vaut toujours un mode. « de … à … » donnerait « à au prorata » : la flèche
  // dit l'avant → après sans buter sur l'article.
  'order_delivery_vat.mode_set': (fact) =>
    byActor(
      fact,
      [
        text('a changé la TVA de la livraison : '),
        valueIn(DELIVERY_VAT_MODE, fact.payload['before'], { inSentence: true }),
        text(' → '),
        valueIn(DELIVERY_VAT_MODE, fact.payload['after'], { inSentence: true }),
      ],
      ['before', 'after'],
    ),

  // LA FLOTTE ET LE DÉPART (preparer-la-tournee.md, lot 2).
  'delivery_vehicle.added': onVehicle('a ajouté', ' à la flotte'),
  'delivery_vehicle.corrected': (fact) =>
    byActor(
      fact,
      [
        text('a corrigé '),
        ...vehicle(fact),
        text(' : '),
        ...fromTo(vehicleIdentity(fact.payload['before']), vehicleIdentity(fact.payload['after'])),
      ],
      ['subjectLabel', 'before', 'after'],
    ),
  'delivery_vehicle.retired': onVehicle('a retiré', ' de la flotte'),
  'delivery_vehicle.reactivated': onVehicle('a remis en service'),
  // Le départ n'est jamais recopié : on cite le point de retrait, nommé au
  // moment du choix. Sans choix précédent, c'était le point par défaut.
  'delivery_departure.chosen': (fact) => {
    const previous = fact.payload['previous'];
    const point = cite(PICKUP_POINT, fact.payload['point']);
    return byActor(
      fact,
      [
        text('a choisi '),
        ...point,
        text(' comme départ des tournées ; '),
        ...(previous === null || previous === undefined
          ? [text('c’était le point par défaut')]
          : [text('c’était '), ...cite(PICKUP_POINT, previous)]),
      ],
      ['subjectLabel', 'point', 'previous'],
    );
  },

  'production_day.closed': productionDayClosed,
  'production_day.retaken': productionDay('a repris', 'commande ajoutée', 'commandes ajoutées'),
  'production_day.reopened': productionDay(
    'a rouvert',
    'commande retirée du plan',
    'commandes retirées du plan',
  ),
  'production_day.resupply_launched': resupplyLaunched,

  'production_container.set': (fact) => {
    const before = fact.payload['before'];
    const after = containerTerms(fact.payload['after']);
    return byActor(
      fact,
      [
        text('a réglé le contenant '),
        ...containerArticle(fact),
        text(' : '),
        ...(recordOf(before) === null ? after : fromTo(containerTerms(before), after)),
      ],
      ['subjectLabel', 'before', 'after'],
    );
  },
  'production_container.removed': (fact) =>
    byActor(
      fact,
      [
        text('a retiré le contenant '),
        ...containerArticle(fact),
        text(', qui était de '),
        ...containerTerms(fact.payload['before']),
      ],
      ['subjectLabel', 'before'],
    ),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
