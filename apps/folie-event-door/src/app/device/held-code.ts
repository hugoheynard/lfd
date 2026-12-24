/** Un code doit quitter l'image ce temps-là pour être lu de nouveau. */
export const GONE_MS = 2_000;

/**
 * **Le même QR tenu devant la caméra ne se lit qu'une fois.** Sans cela, un
 * billet resté sous l'objectif après le vert passerait aussitôt au rouge.
 */
export class HeldCode {
  private held: string | null = null;
  private seenAt = 0;

  /** Ce code est-il à lire ? `null` : l'image est vide. */
  isNew(code: string | null, now: number): boolean {
    if (this.held !== null && now - this.seenAt >= GONE_MS) {
      this.held = null;
    }
    if (code === null) {
      return false;
    }
    const isNew = code !== this.held;
    this.held = code;
    this.seenAt = now;
    return isNew;
  }
}
