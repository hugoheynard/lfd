import type { CustomerAudience } from '@lfd/contracts';
import type {
  OrderingGridCell,
  OrderingGridClient,
  OrderingGridColumn,
  OrderingGridEffect,
  OrderingGridReason,
  OrderingGridRow,
  OrderingGridSetting,
  OrderingGridState,
  SameDayDoor,
} from '@lfd/backoffice-contracts';

import { frenchDay } from './order-opening-page/opening-rule';

/**
 * **La grille « Qui commande », en mots** — ce que l'écran dit des cases que
 * `orderingGridOf` calcule (`documentation/commandes/passation/qui-commande.md`,
 * § 3.3). Aucune règle ici : la grille a déjà décidé, ces fonctions ne font que
 * nommer ses raisons. Pur, sans Angular.
 */

/** Les cinq colonnes, nommées en entier : qui saisit, pour quelle clientèle. */
export const COLUMN_LABELS: Readonly<Record<OrderingGridColumn, string>> = {
  particular_online: 'Particulier en ligne',
  particular_staff: 'Particulier par l’équipe',
  pro_online: 'Pro en ligne',
  pro_commercial: 'Pro par le commercial',
  pro_counter: 'Pro au comptoir',
};

/** Les cinq lignes : sous quelle forme. */
export const ROW_LABELS: Readonly<Record<OrderingGridRow, string>> = {
  scheduled_pickup: 'Programmée, retrait',
  scheduled_delivery: 'Programmée, livraison',
  today_shelf: 'Aujourd’hui, sur stock',
  today_made: 'Aujourd’hui, à produire',
  recurring: 'Panier récurrent, chaque échéance',
};

/** Le badge d'un état ; `none` n'en a pas, la case dit « — ». */
export const STATE_BADGES: Readonly<
  Record<
    Exclude<OrderingGridState, 'none'>,
    {
      readonly variant: 'success' | 'info' | 'alert' | 'neutral' | 'warning';
      readonly label: string;
    }
  >
> = {
  open: { variant: 'success', label: 'ouvert' },
  conditional: { variant: 'info', label: 'sous condition' },
  closed: { variant: 'alert', label: 'fermé' },
  code: { variant: 'neutral', label: 'règle du code' },
  unread: { variant: 'warning', label: 'non lu' },
};

/** Ce que la phrase d'une case dit en tête. */
const STATE_PREFIX: Readonly<Record<OrderingGridState, string>> = {
  open: 'Ouvert',
  conditional: 'Sous condition',
  closed: 'Fermé',
  code: 'Fermé par une règle du code',
  unread: 'Non lu',
  none: '—',
};

/**
 * Pour un client précis (« Voir pour un client », § 3.7) : l'état se dit
 * « pour ce client ». « Non lu » reste ce qu'il est : rien n'a été jugé.
 */
const CLIENT_PREFIX: Readonly<Record<OrderingGridState, string>> = {
  open: 'Ouvert pour ce client',
  conditional: 'Sous condition, pour ce client',
  closed: 'Fermé pour ce client',
  code: 'Fermé pour ce client par une règle du code',
  unread: 'Non lu',
  none: '—',
};

type Audience = 'pros' | 'particuliers';

const AUDIENCE_WORD: Readonly<Record<CustomerAudience, Audience>> = {
  b2b: 'pros',
  b2c: 'particuliers',
};

const AUDIENCE: Readonly<Record<OrderingGridColumn, Audience>> = {
  particular_online: 'particuliers',
  particular_staff: 'particuliers',
  pro_online: 'pros',
  pro_commercial: 'pros',
  pro_counter: 'pros',
};

/** Le réglage non lu : son nom, accordé, et ses numéros. */
const UNREAD: Readonly<
  Record<OrderingGridSetting, { readonly words: string; readonly marks: readonly string[] }>
> = {
  opening: { words: 'l’ouverture de la boutique (① ②) n’a pas pu être lue', marks: ['①', '②'] },
  first_service_day: {
    words: 'le premier jour commandable (②) n’a pas pu être lu',
    marks: ['②'],
  },
  delivery: { words: 'la livraison (④) n’a pas pu être lue', marks: ['④'] },
  pickup: { words: 'les points de retrait (⑤) n’ont pas pu être lus', marks: ['⑤'] },
  same_day: { words: 'le jour même (⑥) n’a pas pu être lu', marks: ['⑥'] },
  counter_stock: { words: 'la vente sans stock (⑧) n’a pas pu être lue', marks: ['⑧'] },
  code: { words: 'une règle du code n’a pas pu être lue', marks: ['code'] },
  deadline: { words: 'l’heure limite n’a pas pu être lue', marks: ['heure limite'] },
};

/**
 * Les numéros des réglages qui décident d'une case, dans l'ordre de ses
 * raisons et sans doublon ; « code » et « heure limite » en mots.
 */
export function settingMarks(cell: OrderingGridCell): readonly string[] {
  const marks = cell.reasons.flatMap(marksOf);
  return marks.filter((mark, index) => marks.indexOf(mark) === index);
}

function marksOf(reason: OrderingGridReason): readonly string[] {
  switch (reason.kind) {
    case 'opening':
      return ['①'];
    case 'first_service_day':
      return ['②'];
    case 'exemption':
      return ['③'];
    case 'delivery':
    case 'offered_may_deliver':
      return ['④'];
    case 'pickup_points':
      return ['⑤'];
    case 'same_day':
    case 'same_day_selection':
      return ['⑥'];
    case 'online_without_stock':
    case 'counter_without_stock':
      return ['⑧'];
    case 'until_deadline':
      return ['heure limite'];
    case 'shop_till_pickup_only':
    case 'no_shelf_for_particular':
    case 'public_payer':
      return ['code'];
    case 'shelf_online':
    case 'shelf_staff':
    case 'recurring_unattended':
      return [];
    case 'unread':
      return UNREAD[reason.setting].marks;
  }
}

/**
 * Une raison, en une proposition, pour la clientèle de sa colonne — ou, pour
 * un client précis, pour la sienne : une société close est servie en
 * particulier jusque dans ses colonnes pro.
 */
export function reasonPhrase(
  reason: OrderingGridReason,
  column: OrderingGridColumn,
  client: OrderingGridClient | null = null,
): string {
  const people = client === null ? AUDIENCE[column] : AUDIENCE_WORD[client.audience];
  switch (reason.kind) {
    case 'opening':
      if (client !== null) {
        return reason.effect === 'closes'
          ? 'la boutique ne lui est pas ouverte (①)'
          : `la boutique est ouverte aux ${people} (①)`;
      }
      return reason.effect === 'closes'
        ? `la boutique est fermée aux ${people} (①)`
        : `la boutique est ouverte aux ${people} (①)`;
    case 'first_service_day':
      return `retraits et livraisons à partir du ${frenchDay(reason.day)} seulement (②)`;
    case 'exemption':
      return 'une exemption le couvre (③)';
    case 'delivery':
      return reason.effect === 'closes'
        ? `la livraison n’est pas proposée aux ${people} (④)`
        : `la livraison est proposée aux ${people} (④)`;
    case 'pickup_points':
      return pickupPhrase(reason, people);
    case 'same_day':
      return sameDayPhrase(reason.door, reason.effect);
    case 'same_day_selection':
      return 'pour les opérations et les articles choisis seulement (⑥)';
    case 'shop_till_pickup_only':
      return 'la commande d’un particulier notée par l’équipe se retire à la boutique, elle ne se livre pas';
    case 'offered_may_deliver':
      return 'seule une commande offerte peut se livrer, et la livraison aux particuliers la juge (④)';
    case 'no_shelf_for_particular':
      return 'la commande d’un particulier notée par l’équipe n’a pas de vitrine';
    case 'shelf_online':
      return 'il faut un plan du jour arrêté, un créneau restant et du stock reçu';
    case 'shelf_staff':
      return 'toujours ouvert à l’équipe, sur le stock reçu du point';
    case 'online_without_stock':
      return `${String(reason.open)} ${plural(reason.open, 'point', 'points')} sur ${String(reason.total)} ${plural(reason.open, 'vend', 'vendent')} en ligne sans le stock reçu (⑧)`;
    case 'counter_without_stock':
      return reason.total === 1
        ? 'le point vend aussi sans le stock reçu (⑧)'
        : `${String(reason.open)} ${plural(reason.open, 'point', 'points')} sur ${String(reason.total)} ${plural(reason.open, 'vend', 'vendent')} aussi sans le stock reçu (⑧)`;
    case 'until_deadline':
      return 'jusqu’à l’heure limite';
    case 'recurring_unattended':
      return 'chaque échéance se passe comme si le pro commandait en ligne, sans dérogation';
    case 'public_payer':
      return 'un organisme public n’a pas de panier récurrent';
    case 'unread':
      return UNREAD[reason.setting].words;
  }
}

/**
 * **Pourquoi une case est ce qu'elle est**, en une phrase : son état, puis les
 * raisons qui le font — celles qui ferment ou conditionnent, et toutes quand
 * la case est ouverte.
 */
export function cellSentence(
  cell: OrderingGridCell,
  column: OrderingGridColumn,
  client: OrderingGridClient | null = null,
): string {
  if (cell.state === 'none') {
    return client === null
      ? 'Cette forme n’existe pas pour cette saisie.'
      : 'Cette saisie ne concerne pas ce client.';
  }
  const prefix = client === null ? STATE_PREFIX[cell.state] : CLIENT_PREFIX[cell.state];
  // Pour un client, l'exemption qui l'ouvre se dit toujours : c'est elle qu'on cherche.
  const deciding =
    cell.state === 'open'
      ? cell.reasons
      : cell.reasons.filter(
          (r) => r.effect !== 'opens' || (client !== null && r.kind === 'exemption'),
        );
  const shown = deciding.length === 0 ? cell.reasons : deciding;
  const phrases = shown.map((reason) => reasonPhrase(reason, column, client));
  return phrases.length === 0 ? `${prefix}.` : `${prefix} : ${phrases.join(' ; ')}.`;
}

function pickupPhrase(
  reason: Extract<OrderingGridReason, { kind: 'pickup_points' }>,
  people: Audience,
): string {
  if (reason.total === 0) {
    return 'aucun point de retrait (⑤)';
  }
  if (reason.effect === 'opens') {
    return reason.total === 1
      ? `le point reçoit les ${people} (⑤)`
      : `les ${String(reason.total)} points reçoivent les ${people} (⑤)`;
  }
  if (reason.effect === 'closes') {
    return reason.total === 1
      ? `${quoted(reason.closedLabels)} ne reçoit pas les ${people} (⑤)`
      : `aucun point ne reçoit les ${people} (⑤)`;
  }
  return `${String(reason.open)} ${plural(reason.open, 'point', 'points')} sur ${String(reason.total)} ${plural(reason.open, 'reçoit', 'reçoivent')} les ${people} — pas ${quoted(reason.closedLabels)} (⑤)`;
}

/** Ce que ⑥ dit à chaque porte. */
function sameDayPhrase(door: SameDayDoor, effect: OrderingGridEffect): string {
  const open = effect !== 'closes';
  switch (door) {
    case 'public_online':
      return open
        ? 'commander pour aujourd’hui est ouvert aux particuliers (⑥)'
        : 'commander pour aujourd’hui est fermé aux particuliers (⑥)';
    case 'pro_online':
      return open
        ? 'les pros commandent pour aujourd’hui en ligne (⑥ « pros » et « pros en ligne »)'
        : 'pas d’aujourd’hui en ligne pour les pros : il faut « pros » et « pros en ligne » (⑥)';
    case 'counter':
      return open
        ? 'l’équipe prend une commande programmée pour aujourd’hui (⑥ « pros »)'
        : 'l’équipe ne prend pas de commande programmée pour aujourd’hui (⑥ « pros »)';
  }
}

function quoted(labels: readonly string[]): string {
  return labels.map((label) => `« ${label} »`).join(', ');
}

function plural(count: number, one: string, many: string): string {
  return count > 1 ? many : one;
}
