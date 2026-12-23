/**
 * ⚠️ **À VALIDER PAR UN JURISTE** (`plan-de-table.md`, § 7, point 5). Combien de
 * jours après la fin du sujet les allergies et les célébrations sont gardées.
 * Le texte d'accord et le registre RGPD annoncent la même durée.
 */
export const RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1_000;

/** Le sujet est fini depuis assez longtemps : plus rien de ses convives ne se garde. */
export function isPastRetention(endsAt: Date, now: Date): boolean {
  return now.getTime() - endsAt.getTime() >= RETENTION_DAYS * DAY_MS;
}
