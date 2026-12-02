import {
  minutesOfDay,
  timeOfMinutes,
  type DeliveryZoneWindowRulePayload,
  type FulfillmentWindow,
  type Weekday,
} from '@lfd/contracts';

/** Les deux rendus d'une grille un jour donné : ce qu'un compte en créneau, ou en échéance, verra. */
export interface ZoneWindowsPreview {
  readonly slots: readonly FulfillmentWindow[];
  readonly deadlines: readonly string[];
}

/**
 * **L'aperçu des fenêtres générées** d'une grille pour un jour de la semaine
 * (plan `plan-fenetres-par-zone.md`, § 1 et § 3.3) — pour l'affichage seulement.
 *
 * Même découpe que `windowsOf` de l'API (lu le 2026-12-02) : une règle vaut le
 * jour qu'elle vise ou tous les jours ; en créneau, les morceaux
 * `[début + k·pas, début + (k+1)·pas]` ; en échéance, toutes les bornes, début
 * du premier et fin du dernier comprises, dédoublonnées et triées. Le serveur
 * reste juge : une règle qu'il refuserait (pas qui ne divise pas, chevauchement)
 * s'affiche ici telle quelle, et c'est l'enregistrement qui le dira.
 */
export function previewZoneWindows(
  rules: readonly DeliveryZoneWindowRulePayload[],
  day: Weekday,
): ZoneWindowsPreview {
  const pieces = rules
    .filter((rule) => rule.weekday === null || rule.weekday === day)
    .flatMap(piecesOf)
    .sort((a, b) => a.start - b.start);
  const bounds = [...new Set(pieces.flatMap((piece) => [piece.start, piece.end]))].sort(
    (a, b) => a - b,
  );
  return {
    slots: pieces.map((piece) => ({
      start: timeOfMinutes(piece.start),
      end: timeOfMinutes(piece.end),
    })),
    deadlines: bounds.map(timeOfMinutes),
  };
}

interface Piece {
  readonly start: number;
  readonly end: number;
}

function piecesOf(rule: DeliveryZoneWindowRulePayload): readonly Piece[] {
  const start = minutesOfDay(rule.startTime);
  const end = minutesOfDay(rule.endTime);
  if (rule.slotMinutes <= 0) {
    return [];
  }
  const pieces: Piece[] = [];
  for (let at = start; at + rule.slotMinutes <= end; at += rule.slotMinutes) {
    pieces.push({ start: at, end: at + rule.slotMinutes });
  }
  return pieces;
}
