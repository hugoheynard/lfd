/** Ce qu'une lecture joint pour savoir de quelle couleur est l'affiche. */
export const THEME_COLOR = { select: { posterColor: true } } as const;

export interface PosterColorRow {
  readonly posterColor: string | null;
  readonly theme: { readonly posterColor: string | null } | null;
}

/** La couleur de la soirée, sinon celle de son thème d'aujourd'hui. */
export function shownPosterColor({ posterColor, theme }: PosterColorRow): string | null {
  return posterColor ?? theme?.posterColor ?? null;
}
