import type { ResaleSettings } from "../../../programme/channels/index.js";

const MINUTE_MS = 60_000;

/**
 * **Ce que le vendeur reçoit** (`plan-e6.md`, § 6.2) si son billet part à
 * `saleCents` : ce que paie l'acheteur, jamais plus que ce que sa carte a payé,
 * moins les frais. Zéro ou moins : l'annonce n'est pas proposée à ce prix.
 */
export function sellerReceives(
  { paidCents, feeCents }: { readonly paidCents: number; readonly feeCents: number },
  saleCents: number,
): number {
  return Math.min(paidCents, saleCents) - feeCents;
}

/** L'instant où la revente ferme : avant l'ouverture des portes, jamais après. */
export function resaleClosesAt(settings: ResaleSettings, doorsAt: Date): Date {
  return new Date(doorsAt.getTime() - settings.closesMinutesBefore * MINUTE_MS);
}

/** Fermée par l'équipe, ou l'heure passée. `doorsAt` : `null`, la séance n'existe plus. */
export function isResaleOver(settings: ResaleSettings, doorsAt: Date | null, at: Date): boolean {
  return (
    settings.price === null ||
    doorsAt === null ||
    at.getTime() >= resaleClosesAt(settings, doorsAt).getTime()
  );
}
