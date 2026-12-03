import { InjectionToken } from '@angular/core';
import type { DeliveryDayWindowsView } from '@lfd/contracts';

/**
 * **Les fenêtres de la zone d'un code postal, un jour donné** — la lecture
 * même que la passation fait avant de juger (`GET /delivery-zones/windows`).
 *
 * Une zone qui génère ses fenêtres remplace celles du carnet, et le serveur
 * refuse tout autre créneau, pro comme particulier, équipe comprise : l'écran
 * de saisie ne propose donc que la grille de la zone.
 *
 * Un jeton plutôt que le service : l'application le fournit
 * (`app.config.ts`), et un écran monté sans lui (les specs) garde les
 * fenêtres du carnet — la passation juge de toute façon.
 *
 * @param day le jour livré, `YYYY-MM-DD`.
 */
export type ZoneDayWindowsReader = (
  postalCode: string,
  day: string,
) => Promise<DeliveryDayWindowsView>;

export const ZONE_DAY_WINDOWS = new InjectionToken<ZoneDayWindowsReader>('ZONE_DAY_WINDOWS');
