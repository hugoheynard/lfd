import {
  timeOfMinutes,
  type FulfillmentWindow,
  type Weekday,
  type WindowMode,
} from "@lfd/contracts";

import type { DeliveryZoneWindowRule } from "./delivery-zone-window-rule.js";

/** Les fenêtres qu'une grille rend un jour donné, dans le mode de l'adresse. */
export type ZoneWindows =
  | { readonly mode: "slot"; readonly slots: readonly FulfillmentWindow[] }
  | { readonly mode: "deadline"; readonly deadlines: readonly string[] };

/**
 * **Les fenêtres générées** d'une grille pour un jour — `null` = sans jour
 * choisi, les seules règles « tous les jours » (plan
 * `plan-fenetres-par-zone.md`, § 1 et § 3.3). Pure.
 *
 * - `slot` : chaque règle du jour découpée en morceaux
 *   `[start + k·pas, start + (k+1)·pas]`, du plus tôt au plus tard ;
 * - `deadline` : toutes les bornes de ces morceaux, le début du premier et la
 *   fin du dernier compris (Hugo, 2026-12-02), dédoublonnées — deux règles bout
 *   à bout partagent une borne — et triées.
 */
export function windowsOf(
  rules: readonly DeliveryZoneWindowRule[],
  day: Weekday | null,
  mode: WindowMode,
): ZoneWindows {
  const pieces = rules
    .filter((rule) => rule.appliesOn(day))
    .flatMap((rule) => piecesOf(rule))
    .sort((a, b) => a.start - b.start);
  if (mode === "slot") {
    return {
      mode,
      slots: pieces.map((piece) => ({
        start: timeOfMinutes(piece.start),
        end: timeOfMinutes(piece.end),
      })),
    };
  }
  const bounds = new Set(pieces.flatMap((piece) => [piece.start, piece.end]));
  return {
    mode,
    deadlines: [...bounds].sort((a, b) => a - b).map((minutes) => timeOfMinutes(minutes)),
  };
}

interface Piece {
  readonly start: number;
  readonly end: number;
}

function piecesOf(rule: DeliveryZoneWindowRule): readonly Piece[] {
  const pieces: Piece[] = [];
  for (let start = rule.startMinutes; start < rule.endMinutes; start += rule.slotMinutes) {
    pieces.push({ start, end: start + rule.slotMinutes });
  }
  return pieces;
}
