import { effect, inject, signal } from '@angular/core';
import type {
  DeliveryAddressView,
  DeliveryDayWindowsView,
  FulfillmentWindow,
  Weekday,
} from '@lfd/contracts';

import { fill } from '../copy/client-copy.service';
import { formatWindow } from '../format-hour';
import { DeliveryDayWindowsGateway } from './delivery-day-windows.gateway';
import { bookSlotsOfDay, deadlinesOfDay } from './delivery-window';

/**
 * **Les heures de la zone de livraison, à l'écran** (plan
 * `plan-fenetres-par-zone.md`, D2, § 3.4 bis) : ce qu'une zone répond pour un
 * code postal un jour donné, et ce que l'écran en tire.
 *
 * En zone générée, la grille de la zone REMPLACE les heures de l'adresse : ce
 * sont les seules proposées, et la fenêtre du commercial se tait. Hors zone
 * générée, ou tant que la réponse n'est pas arrivée, l'adresse garde les
 * siennes. La passation juge de toute façon.
 */

/** La réponse d'une zone qui génère ses heures ce jour-là. */
export type GeneratedDayWindows = Extract<DeliveryDayWindowsView, { source: 'generated' }>;

/** Les réponses des zones que suit un écran. */
export interface ZoneDayWindows {
  /** La réponse pour ce code postal ce jour-là — `null` tant qu'elle n'est pas arrivée. */
  answer(postalCode: string, day: string): DeliveryDayWindowsView | null;
}

/**
 * Lit, tant que l'écran vit, la zone de chaque code postal DISTINCT que rend
 * `codes`, le jour que rend `day` — une lecture par code postal, relancée quand
 * l'un ou l'autre change. À appeler dans un contexte d'injection.
 */
export function followZoneDayWindows(
  codes: () => readonly string[],
  day: () => string,
): ZoneDayWindows {
  const gateway = inject(DeliveryDayWindowsGateway);
  const answers = signal<ReadonlyMap<string, DeliveryDayWindowsView>>(new Map());
  effect((onCleanup) => {
    const date = day();
    const distinct = new Set(
      codes()
        .map((code) => code.trim())
        .filter((code) => code !== ''),
    );
    const readings = [...distinct].map((code) =>
      gateway.read(code, date).subscribe((view) => {
        answers.update((known) => new Map(known).set(answerKey(code, date), view));
      }),
    );
    onCleanup(() => {
      readings.forEach((reading) => reading.unsubscribe());
    });
  });
  return {
    answer: (postalCode, date) => answers().get(answerKey(postalCode.trim(), date)) ?? null,
  };
}

function answerKey(postalCode: string, day: string): string {
  return `${postalCode}@${day}`;
}

/** La grille de la zone quand elle génère ses heures, sinon `null`. */
export function generatedGrid(view: DeliveryDayWindowsView | null): GeneratedDayWindows | null {
  return view !== null && view.source === 'generated' ? view : null;
}

/**
 * La grille qui s'impose à cette adresse. Une adresse livrée à heure précise
 * garde ses heures : la zone n'en génère pas, et la passation les juge seules.
 */
export function gridFor(
  view: DeliveryDayWindowsView | null,
  address: DeliveryAddressView | null,
): GeneratedDayWindows | null {
  return address?.specs.windowMode === 'exact' ? null : generatedGrid(view);
}

/** Les échéances proposées ce jour : celles de la grille de la zone, sinon celles de l'adresse. */
export function proposedDeadlines(
  grid: GeneratedDayWindows | null,
  address: DeliveryAddressView | null,
  day: Weekday | null,
): readonly string[] {
  return grid?.deadlines ?? deadlinesOfDay(address?.specs.deadlines, day);
}

/** Les créneaux proposés ce jour : ceux de la grille de la zone, sinon ceux du carnet. */
export function proposedSlots(
  grid: GeneratedDayWindows | null,
  address: DeliveryAddressView | null,
  day: Weekday | null,
): readonly FulfillmentWindow[] {
  return grid?.slots ?? bookSlotsOfDay(address, day);
}

/** Les adresses dont la zone génère ses heures ce jour-là, par identifiant. */
export function generatedAddressIds(
  addresses: readonly DeliveryAddressView[],
  day: string,
  zones: ZoneDayWindows,
): ReadonlySet<string> {
  return new Set(
    addresses
      .filter((address) => gridFor(zones.answer(address.codePostal, day), address) !== null)
      .map((address) => address.id),
  );
}

/**
 * La fenêtre qu'une rangée du carnet affiche pour cette adresse, ou `''` —
 * et `''` quand sa zone génère ses heures, qui remplacent celles du commercial.
 *
 * 🔴 **`everyday` SEULEMENT.** Un carnet peut déclarer ses créneaux par JOUR
 * (`perDay`) ; la rangée ne parle pas d'un jour, donc en nommer un reviendrait
 * à tirer un jour au sort. Une adresse sans créneau global ne dit rien.
 *
 * `formatWindow` et non un gabarit local : la même fenêtre s'écrit dans
 * plusieurs surfaces de l'app, et une façon de plus de la composer finirait par
 * différer d'un tiret.
 */
export function bookLineWindow(
  address: DeliveryAddressView,
  replaced: boolean,
  gabarit: string,
  before: string,
): string {
  // Jour `null` : seuls les créneaux « tous les jours » répondent.
  const slots = replaced ? [] : bookSlotsOfDay(address, null);
  if (slots.length === 0) {
    return '';
  }
  const text = slots.map((slot) => formatWindow(slot.start, slot.end, before)).join(' · ');
  return fill(gabarit, { window: text });
}
