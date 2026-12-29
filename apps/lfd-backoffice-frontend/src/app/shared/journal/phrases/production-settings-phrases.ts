import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { recordOf, type Payload } from '../payload-read';
import {
  byActor,
  countOf,
  inUnit,
  said,
  subject,
  subjectLabelOf,
  text,
  valueIn,
  type Phrase,
  type Segment,
} from '../phrase';
import {
  PLAN_ARREST_MODE,
  PRODUCTION_CLOSE_MODE,
  PRODUCTION_TRACKING_LEVEL,
} from '../values/orders-values';

/**
 * **Les réglages du fournil** (plan `documentation/fournil/arret-du-plan.md`,
 * lot A1) — le miroir de `PRODUCTION_SETTINGS_FACTS` dans `@lfd/contracts`.
 *
 * Le réglage d'arrêt se dit en entier, avant et après : un mode et l'heure qui
 * le règle tiennent en une expression. L'heure de l'autre mode, gardée pour
 * l'aller-retour, se dit aussi — sans quoi la phrase la perdrait.
 */

/** « manuel, alerte à 21:00, arrêt à 20:00 ». */
function closeTerms(raw: unknown): Segment[] {
  const settings = recordOf(raw);
  if (settings === null) {
    return [text('les valeurs par défaut')];
  }
  const hours: Segment[] = [];
  if (typeof settings['alertAt'] === 'string') {
    hours.push(text(', alerte à '), inUnit('clockTime', settings['alertAt']));
  }
  if (typeof settings['closeAt'] === 'string') {
    hours.push(text(', arrêt à '), inUnit('clockTime', settings['closeAt']));
  }
  return [valueIn(PRODUCTION_CLOSE_MODE, settings['mode'], { inSentence: true }), ...hours];
}

/** « automatique », « manuel, arrêt de secours le jour même à 04:00 ». */
function planArrestTerms(raw: unknown): Segment[] {
  const arrest = recordOf(raw);
  if (arrest === null) {
    return [text('les valeurs par défaut')];
  }
  const mode = valueIn(PLAN_ARREST_MODE, arrest['mode'], { inSentence: true });
  const fallback = recordOf(arrest['fallback']);
  if (fallback === null) {
    return [mode];
  }
  const day = fallback['daysBefore'] === 0 ? 'le jour même' : 'la veille';
  return [mode, text(`, arrêt de secours ${day} à `), inUnit('clockTime', fallback['time'])];
}

/**
 * Ce qui a changé du rangement du fournil : le mode, les sous-catégories,
 * l'ordre des produits et des fiches du dossier, ses pages « par tranche horaire »,
 * la procédure de livraison sur ses bons. Un champ
 * absent d'un fait ancien valait son défaut. Sans rien d'autre de changé, la
 * phrase dit les sous-catégories.
 */
function displayTerms(payload: Payload): Segment[] {
  const previous = recordOf(payload['previous']);
  const changed = (key: string, fallback: unknown): boolean =>
    (payload[key] ?? fallback) !== (previous?.[key] ?? fallback);
  const terms = [
    ...(changed('grouping', 'shelf')
      ? [
          payload['grouping'] === 'workstation'
            ? 'a rangé le fournil par poste (mode prod)'
            : 'a rangé le fournil par rayon (mode boutique)',
        ]
      : []),
    ...(changed('dossierLineOrder', 'quantity')
      ? [
          payload['dossierLineOrder'] === 'alphabetical'
            ? 'a classé les produits du dossier par ordre alphabétique'
            : 'a classé les produits du dossier par quantité',
        ]
      : []),
    ...(changed('dossierCalendar', true)
      ? [
          payload['dossierCalendar'] === false
            ? 'a retiré du dossier les pages par tranche horaire'
            : 'a remis au dossier les pages par tranche horaire',
        ]
      : []),
    ...(changed('dossierSheetOrder', 'reference')
      ? [
          `a classé les fiches de commande du dossier ${sheetOrderWords(payload['dossierSheetOrder'])}`,
        ]
      : []),
    ...(changed('dossierPublicPickupLayout', 'sheets')
      ? [pickupLayoutWords(payload['dossierPublicPickupLayout'])]
      : []),
    ...(changed('dossierDeliveryProcedure', false)
      ? [
          payload['dossierDeliveryProcedure'] === true
            ? 'a fait imprimer la procédure de livraison sur les bons et BL du dossier'
            : 'a retiré la procédure de livraison des bons et BL du dossier',
        ]
      : []),
    ...hiddenPartTerms(payload['dossierHiddenParts'], previous?.['dossierHiddenParts']),
  ];
  if (terms.length === 0 || changed('showSubcategories', false)) {
    terms.push(
      payload['showSubcategories'] === true
        ? 'a affiché les sous-catégories au fournil'
        : 'a masqué les sous-catégories au fournil',
    );
  }
  return [text(terms.join(' et '))];
}

/** « a retiré du dossier : BL, couverture », « a remis au dossier : … ». */
function hiddenPartTerms(raw: unknown, before: unknown): readonly string[] {
  const now = Array.isArray(raw) ? raw : [];
  const then = Array.isArray(before) ? before : [];
  const named = (inside: readonly unknown[], outside: readonly unknown[]): string =>
    DOSSIER_COPY_PARTS.filter(([part]) => inside.includes(part) && !outside.includes(part))
      .map(([, label]) => label)
      .join(', ');
  const removed = named(now, then);
  const restored = named(then, now);
  return [
    ...(removed === '' ? [] : [`a retiré du dossier : ${removed}`]),
    ...(restored === '' ? [] : [`a remis au dossier : ${restored}`]),
  ];
}

/** « par heure prévue, puis par client ». */
function sheetOrderWords(raw: unknown): string {
  switch (raw) {
    case 'due_time':
      return 'par heure prévue';
    case 'customer':
      return 'par ordre alphabétique des clients';
    case 'due_time_customer':
      return 'par heure prévue, puis par client';
    default:
      return 'par numéro de commande';
  }
}

/** « toujours vert, marge de 15 min ». */
function trackingTerms(raw: unknown): Segment[] {
  const settings = recordOf(raw);
  if (settings === null) {
    return [text('les valeurs par défaut')];
  }
  const margin = settings['marginMinutes'];
  return [
    valueIn(PRODUCTION_TRACKING_LEVEL, settings['level'], { inSentence: true }),
    ...(typeof margin === 'number' ? [text(`, marge de ${String(margin)} min`)] : []),
  ];
}

const closedDay =
  (verb: string): Phrase =>
  (fact) =>
    byActor(
      fact,
      [text(verb), subject(fact, inUnit('day', fact.payload['serviceDay']).text)],
      ['subjectLabel', 'serviceDay'],
    );

/**
 * « a renvoyé le dossier du mardi 24 décembre (version 3) à 2 destinataires »
 * (`les-versions-du-plan.md`). Des comptes seulement, comme l'envoi.
 */
const dossierResent: Phrase = (fact) => {
  const day = inUnit('day', fact.payload['serviceDay']).text;
  const requested = countOf(fact.payload['requested'], 'destinataire', 'destinataires');
  const version = fact.payload['version'];
  return byActor(
    fact,
    [
      text('a renvoyé le dossier du '),
      subject(fact, day),
      ...(typeof version === 'number' ? [text(` (version ${String(version)})`)] : []),
      text(' à '),
      ...(requested === null ? [text('ses destinataires')] : [requested]),
    ],
    ['subjectLabel', 'serviceDay', 'version', 'requested'],
  );
};

/**
 * « a ajouté Jeanne Martin aux destinataires du dossier du jour » (plan
 * `dossier-prod-du-jour.md`, E2). Le fait ne porte pas l'adresse : le journal
 * n'écrit aucun e-mail.
 */
const dossierRecipient =
  (verb: string, tail: string): Phrase =>
  (fact) =>
    byActor(
      fact,
      [text(verb), subject(fact, subjectLabelOf(fact) ?? 'une personne'), text(tail)],
      ['subjectLabel', 'kind', 'staffUserId'],
    );

/**
 * « Le dossier du 7 octobre 2026 a été envoyé à 2 destinataires (1 échec) »
 * (plan `dossier-prod-du-jour.md`, E3). L'auteur est le système : la phrase
 * dit le geste, sans nom. Ni adresse ni nom de destinataire — la cloche
 * nomme les échecs.
 */
const dossierSent: Phrase = (fact) => {
  const day = inUnit('day', fact.payload['serviceDay']).text;
  const sent = countOf(fact.payload['sent'], 'destinataire', 'destinataires');
  const failed = countOf(fact.payload['failed'], 'échec', 'échecs');
  const completed = fact.payload['completed'] === true;
  return {
    ...said(
      [
        text(completed ? 'Le dossier complété du ' : 'Le dossier du '),
        subject(fact, day),
        text(' a été envoyé à '),
        ...(sent === null ? [text('ses destinataires')] : [sent]),
        ...(failed === null || fact.payload['failed'] === 0 ? [] : [text(' ('), failed, text(')')]),
      ],
      ['subjectLabel', 'serviceDay', 'sent', 'failed', 'completed'],
    ),
    namesActor: true,
  };
};

/**
 * « tranches fixes à 05:00, 07:00 », « tranches fixes, aucune heure »,
 * « tranches calculées » (plan `fournil/le-previsionnel.md`, T1).
 */
function trancheTerms(raw: unknown): Segment[] {
  const settings = recordOf(raw);
  if (settings === null) {
    return [text('les valeurs par défaut')];
  }
  if (settings['mode'] === 'computed') {
    return [text('tranches calculées')];
  }
  if (settings['mode'] === 'waves') {
    return waveTerms(settings['waves']);
  }
  const hours = Array.isArray(settings['fixedTranches'])
    ? settings['fixedTranches'].filter((hour): hour is string => typeof hour === 'string')
    : [];
  if (hours.length === 0) {
    return [text('tranches fixes, aucune heure')];
  }
  return [
    text('tranches fixes à '),
    ...hours.flatMap((hour, index) => [
      ...(index === 0 ? [] : [text(', ')]),
      inUnit('clockTime', hour),
    ]),
  ];
}

/** « vagues Matin à 05:00, Après-midi à 12:00 », ou « vagues, aucune vague ». */
function waveTerms(raw: unknown): Segment[] {
  const waves = Array.isArray(raw)
    ? raw.flatMap((wave) => {
        const entry = recordOf(wave);
        const label = entry?.['label'];
        const startsAt = entry?.['startsAt'];
        return typeof label === 'string' && typeof startsAt === 'string'
          ? [{ label, startsAt }]
          : [];
      })
    : [];
  if (waves.length === 0) {
    return [text('vagues, aucune vague')];
  }
  return [
    text('vagues '),
    ...waves.flatMap((wave, index) => [
      ...(index === 0 ? [] : [text(', ')]),
      text(`${wave.label} à `),
      inUnit('clockTime', wave.startsAt),
    ]),
  ];
}

/** Les parties du dossier, dans l'ordre du papier, et leur nom dans une phrase. */
const DOSSIER_COPY_PARTS: readonly (readonly [string, string])[] = [
  ['cover', 'couverture'],
  ['recap', 'totaux'],
  ['calendar', 'calendriers'],
  ['orders', 'fiches de commande'],
  ['pickupTable', 'tableau des retraits particuliers'],
  ['deliveryNotes', 'BL'],
  ['resupplies', 'fiches de réassort'],
  ['functionSheets', 'fiches de fonction'],
  ['crates', 'récupération de contenant'],
];

/** « BL ×3, fiches de commande ×2 » — seules les parties à plus d'un exemplaire. */
function dossierCopyTerms(raw: unknown): Segment[] {
  const copies = recordOf(raw);
  if (copies === null) {
    return [text('les valeurs par défaut')];
  }
  const many = DOSSIER_COPY_PARTS.flatMap(([part, label]) => {
    const value = copies[part];
    return typeof value === 'number' && value > 1 ? [`${label} ×${String(value)}`] : [];
  });
  return [text(many.length === 0 ? 'un exemplaire de chaque' : many.join(', '))];
}

/**
 * « a ajouté le raccourci du fournil 1 plaque (VIE-001), 24 pièces » (plan
 * `fournil/la-fiche-d-atelier.md`, S1). Le nom et le produit sont
 * le sujet ; les pièces se disent.
 */
const batchShortcut =
  (verb: string): Phrase =>
  (fact) => {
    const pieces = countOf(fact.payload['pieces'], 'pièce', 'pièces');
    return byActor(
      fact,
      [
        text(verb),
        subject(fact, subjectLabelOf(fact) ?? 'un raccourci'),
        ...(pieces === null ? [] : [text(', '), pieces]),
      ],
      ['subjectLabel', 'sku', 'label', 'pieces'],
    );
  };

/** « a modifié le raccourci … : 30 pièces ; c’était « 1 plaque », 24 pièces ». */
const batchShortcutUpdated: Phrase = (fact) => {
  const pieces = countOf(fact.payload['pieces'], 'pièce', 'pièces');
  const previous = recordOf(fact.payload['previous']);
  const before = countOf(previous?.['pieces'], 'pièce', 'pièces');
  const beforeLabel = typeof previous?.['label'] === 'string' ? previous['label'] : null;
  return byActor(
    fact,
    [
      text('a modifié le raccourci du fournil '),
      subject(fact, subjectLabelOf(fact) ?? 'un raccourci'),
      ...(pieces === null ? [] : [text(' : '), pieces]),
      ...(beforeLabel === null ? [] : [text(` ; c’était « ${beforeLabel} »`)]),
      ...(before === null ? [] : [text(', '), before]),
    ],
    ['subjectLabel', 'sku', 'label', 'pieces', 'previous'],
  );
};

export const PRODUCTION_SETTINGS_PHRASES = {
  'production_batch_shortcut.created': batchShortcut('a ajouté le raccourci du fournil '),
  'production_batch_shortcut.updated': batchShortcutUpdated,
  'production_batch_shortcut.removed': batchShortcut('a supprimé le raccourci du fournil '),
  'production_tranche_settings.updated': (fact) =>
    byActor(
      fact,
      [
        text('a réglé les tranches de production : '),
        ...trancheTerms(fact.payload),
        text(' ; c’était '),
        ...trancheTerms(fact.payload['previous']),
      ],
      ['mode', 'fixedTranches', 'waves', 'previous'],
    ),
  'production_dossier_copy_settings.updated': (fact) =>
    byActor(
      fact,
      [
        text('a réglé les exemplaires du dossier : '),
        ...dossierCopyTerms(fact.payload),
        text(' ; c’était '),
        ...dossierCopyTerms(fact.payload['previous']),
      ],
      [...DOSSIER_COPY_PARTS.map(([part]) => part), 'previous'],
    ),
  'production_display_settings.updated': (fact) =>
    byActor(fact, displayTerms(fact.payload), [
      'showSubcategories',
      'grouping',
      'dossierLineOrder',
      'dossierCalendar',
      'dossierSheetOrder',
      'dossierHiddenParts',
      'dossierPublicPickupLayout',
      'dossierDeliveryProcedure',
      'previous',
    ]),
  'production_tracking_settings.updated': (fact) =>
    byActor(
      fact,
      [
        text('a réglé le suivi du fournil : '),
        ...trackingTerms(fact.payload),
        text(' ; c’était '),
        ...trackingTerms(fact.payload['previous']),
      ],
      ['level', 'marginMinutes', 'previous'],
    ),
  'production_plan_arrest_setting.updated': (fact) =>
    byActor(
      fact,
      [
        text('a réglé l’arrêt du plan : '),
        ...planArrestTerms(fact.payload['arrest']),
        text(' ; c’était '),
        ...planArrestTerms(fact.payload['previous']),
      ],
      ['arrest', 'previous'],
    ),
  'production_settings.close_changed': (fact) =>
    byActor(
      fact,
      [
        text('a réglé l’arrêt du plan : '),
        ...closeTerms(fact.payload['after']),
        text(' ; c’était '),
        ...closeTerms(fact.payload['before']),
      ],
      ['before', 'after'],
    ),
  'production_closed_day.added': closedDay('a fermé le fournil le '),
  'production_closed_day.removed': closedDay('a rouvert le fournil le '),
  'production_dossier_recipient.added': dossierRecipient(
    'a ajouté ',
    ' aux destinataires du dossier du jour',
  ),
  'production_dossier_recipient.removed': dossierRecipient(
    'a retiré ',
    ' des destinataires du dossier du jour',
  ),
  'production_day.dossier_sent': dossierSent,
  'production_day.dossier_resent': dossierResent,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;

/** Le format des retraits particuliers, tel que le geste l'a posé. */
function pickupLayoutWords(layout: unknown): string {
  switch (layout) {
    case 'table':
      return 'a rangé les retraits particuliers du dossier en tableau';
    case 'table_and_notes':
      return 'a rangé les retraits particuliers du dossier en tableau, suivi de leurs BL';
    default:
      return 'a rendu aux retraits particuliers du dossier un bon par commande';
  }
}
