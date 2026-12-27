import type { ProductionForecastDay, ProductionForecastDayState } from '@lfd/backoffice-contracts';

import type { ForecastColumn, ForecastColumnTone, ForecastFootRow } from './forecast-column';

/**
 * La **plage** du prévisionnel et ses en-têtes de colonne — de l'arithmétique
 * pure, séparée de la grille parce qu'elle change pour d'autres raisons.
 *
 * 🔴 **Tout se calcule en UTC, à minuit.** Un `setDate()` en heure locale
 * redouble un jour au passage à l'heure d'hiver — un dimanche fantôme dans la
 * plage, une colonne de trop, et personne ne chercherait là. Le serveur applique
 * la même règle sur `ServiceRange` ; les deux doivent tomber d'accord, sans quoi
 * l'écran demanderait sept jours et en recevrait huit.
 */

/** La fenêtre par défaut : aujourd'hui plus six jours. */
export const FORECAST_DAYS = 7;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' });
const DAY_MONTH = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** Une colonne, prête à afficher. */
export interface ForecastHeader {
  readonly date: string;
  /** `lun.` — le jour de la semaine, abrégé. */
  readonly weekday: string;
  /** `1 sept.` — la date, abrégée. */
  readonly dayMonth: string;
  /** `aujourd'hui`, `J+1`, … — la distance, qui est la vraie question. */
  readonly offset: string;
  readonly totalUnits: number;
  /** En combien de commandes ces pièces se répartissent — le pied de la table. */
  readonly orderCount: number;
  /** La part des réassorts pour demain dans `totalUnits` (lot R3d). */
  readonly resupplyUnits: number;
  /**
   * Planifié, non commandé : les brouillons du planificateur des pros, à part
   * de `totalUnits`. `0` sur une journée arrêtée (le serveur le dit ainsi).
   */
  readonly plannedUnits: number;
  /** La journée est arrêtée : son chiffre est un fait, pas une prévision. */
  readonly closed: boolean;
  readonly today: boolean;
  /** Le jour le plus chargé de la plage — la seule colonne teintée. */
  readonly peak: boolean;
  /** L'état calculé par le serveur, à l'heure de Paris — jamais recalculé ici. */
  readonly state: ProductionForecastDayState;
  /**
   * La surcouche de la colonne entière (plan d'arrêt §5), ou `null` :
   * `overdue` en alerte, `current` = production du jour arrêtée (accent),
   * `past` grisée, `closedDay` atténuée autrement.
   */
  readonly tone: ForecastColumnTone | null;
  /** Le mot court de l'en-tête qui nomme l'état — `null` quand rien n'est à dire. */
  readonly stateLabel: string | null;
}

// Une journée future arrêtée n'a pas de surcouche : son mot suffit.
function toneOf(state: ProductionForecastDayState, today: boolean): ForecastColumnTone | null {
  switch (state) {
    case 'overdue':
      return 'overdue';
    case 'past':
      return 'past';
    case 'closedDay':
      return 'closedDay';
    case 'closed':
      return today ? 'current' : null;
    case 'open':
      return null;
  }
}

function stateLabelOf(state: ProductionForecastDayState): string | null {
  switch (state) {
    case 'overdue':
      return 'Plan non arrêté';
    case 'closed':
      return 'Arrêté';
    case 'closedDay':
      return 'Fournil fermé';
    case 'past':
    case 'open':
      return null;
  }
}

/** `AAAA-MM-JJ` d'un instant, en heure LOCALE — le jour tel que l'équipe le dit. */
export function isoDay(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Le jour `AAAA-MM-JJ` décalé de `days` — en UTC, donc sans jour fantôme. */
export function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + days * ONE_DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/**
 * La borne haute d'une fenêtre qui commence à `from`.
 *
 * `FORECAST_DAYS - 1` parce que les deux bornes sont **comprises** : sept jours
 * à couvrir vont de J à J+6, et se tromper d'un cran ici afficherait huit
 * colonnes dont la dernière serait toujours vide.
 */
export function windowEnd(from: string, days = FORECAST_DAYS): string {
  return shiftDay(from, days - 1);
}

/**
 * Les en-têtes des colonnes.
 *
 * `today` est comparé au jour LOCAL : c'est le jour tel que l'équipe le dit, et
 * le marquer d'après l'UTC ferait basculer le repère à une heure du matin.
 *
 * Le **pic** vient du serveur et n'est pas recalculé ici : le déduire de ce qui
 * est affiché donnerait un pic différent selon la plage ouverte, donc un pic qui
 * bouge quand on navigue — alors que c'est précisément l'information qu'on vient
 * chercher.
 */
export function forecastHeaders(
  days: readonly ProductionForecastDay[],
  peakDate: string | null,
  today: string,
): readonly ForecastHeader[] {
  return days.map((day) => {
    // Un plan qui attend une personne n'est pas en retard : ni alerte, ni « non arrêté ».
    const awaiting = !day.closed && day.manualArrest?.awaiting === true;
    const date = new Date(`${day.date}T00:00:00.000Z`);
    return {
      date: day.date,
      weekday: WEEKDAY.format(date),
      dayMonth: DAY_MONTH.format(date),
      offset: offsetLabel(today, day.date),
      totalUnits: day.totalUnits,
      orderCount: day.orderCount,
      resupplyUnits: day.resupplyUnits,
      plannedUnits: day.plannedUnits ?? 0,
      closed: day.closed,
      today: day.date === today,
      peak: day.date === peakDate,
      state: day.state,
      tone: awaiting ? null : toneOf(day.state, day.date === today),
      stateLabel: awaiting ? 'À arrêter' : stateLabelOf(day.state),
    };
  });
}

/**
 * « aujourd'hui », « J+2 », « J−1 ». La distance plutôt que la date : celui qui
 * ouvre cet écran cherche **quand** ça lui tombe dessus, pas quel jour on est.
 */
function offsetLabel(today: string, date: string): string {
  const days = Math.round(
    (Date.parse(`${date}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`)) / ONE_DAY_MS,
  );
  if (days === 0) {
    return 'aujourd’hui';
  }
  return days > 0 ? `J+${String(days)}` : `J−${String(-days)}`;
}

/**
 * Le pied du prévisionnel par jours : pièces, part des réassorts, commandes,
 * et ce qui est planifié sans être commandé — à part, jamais dans le total.
 */
export const DAY_FOOT_ROWS: readonly ForecastFootRow[] = [
  { key: 'pieces', label: 'Total pièces', kind: 'total' },
  { key: 'resupplies', label: 'dont réassorts', kind: 'resupplies' },
  { key: 'orders', label: 'Commandes', kind: 'detail' },
  { key: 'planned', label: 'Planifié, non commandé', kind: 'planned' },
];

/** Un nombre de pied : un zéro est une case vide, pas un « 0 ». */
function footFigure(value: number): string {
  return value === 0 ? '' : String(value);
}

/** Un « en plus » de pied : `+70`, et vide pour zéro. */
function plannedFigure(value: number): string {
  return value === 0 ? '' : `+${String(value)}`;
}

/**
 * Les en-têtes de jours, en colonnes de la table. Une journée arrêtée est un
 * fait ; une journée ouverte, une prévision.
 */
export function dayColumns(headers: readonly ForecastHeader[]): readonly ForecastColumn[] {
  return headers.map((day) => ({
    key: day.date,
    overline: `${day.offset}${day.peak ? ' · pic' : ''}`,
    title: `${day.weekday} ${day.dayMonth}`,
    subtitle: null,
    figure: String(day.totalUnits),
    mention: day.stateLabel,
    settled: day.closed,
    peak: day.peak,
    tone: day.tone,
    foot: [
      footFigure(day.totalUnits),
      footFigure(day.resupplyUnits),
      footFigure(day.orderCount),
      plannedFigure(day.plannedUnits),
    ],
  }));
}
