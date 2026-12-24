/**
 * Le rendez-vous, son créneau et le jour du calendrier qui ont créé cette date. Le jour ne
 * change jamais, même si la soirée est déplacée : il ne sera pas recréé.
 */
export interface DateOrigin {
  readonly recurringEventId: string;
  readonly slotId: string;
  readonly day: string;
}

export interface EventOrigin extends DateOrigin {
  /**
   * Quelqu'un a changé un réglage copié. Un fait noté, jamais déduit d'une
   * comparaison : le rendez-vous ne réécrit plus cette date sans qu'on le demande.
   */
  readonly handEdited: boolean;
}

/** Ce qu'une date recopie de son thème. */
export interface ThemeCopy<Text> {
  readonly themeId: string | null;
  readonly posterUrl: string | null;
  readonly text: Text | null;
}
