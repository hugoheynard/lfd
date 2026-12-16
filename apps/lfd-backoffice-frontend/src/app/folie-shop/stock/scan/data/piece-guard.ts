import type { SeenCode } from './seen-code';

/** Un code doit quitter l'image ce temps-là pour être une autre pièce. */
export const GONE_MS = 1_500;

/**
 * **Une pièce tenue devant la caméra ne compte qu'une fois** (`plan-stock.md`,
 * § 6). Un code déjà compté l'est encore s'il revient après avoir quitté l'image.
 *
 * Le code-barres et le QR d'une étiquette disent le même texte
 * (`labels/data/label-code.ts`) : lus ensemble ou l'un après l'autre, ils sont un
 * seul code.
 *
 * Un code-barres se lit deux images de suite avant de compter : flou, il peut
 * rendre un autre numéro dont la clé tombe juste. Un QR corrige ses erreurs.
 */
export class PieceGuard {
  /** Les codes comptés encore devant la caméra, et l'instant où chacun a été vu. */
  private readonly counted = new Map<string, number>();
  /** Le code-barres lu dans l'image précédente, qui attend sa confirmation. */
  private candidate: string | null = null;

  /** Le code à compter dans cette image, ou `null`. Les codes viennent du centre vers le bord. */
  next(codes: readonly SeenCode[], now: number): string | null {
    for (const [text, seenAt] of this.counted) {
      if (now - seenAt >= GONE_MS) {
        this.counted.delete(text);
      }
    }
    for (const { text } of codes) {
      if (this.counted.has(text)) {
        this.counted.set(text, now);
      }
    }
    const [aimed] = codes;
    const before = this.candidate;
    this.candidate = aimed?.kind === 'linear' ? aimed.text : null;
    if (aimed === undefined || this.counted.has(aimed.text)) {
      return null;
    }
    if (aimed.kind === 'linear' && aimed.text !== before) {
      return null;
    }
    this.counted.set(aimed.text, now);
    return aimed.text;
  }
}
