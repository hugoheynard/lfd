import type { WritableSignal } from '@angular/core';

import type { NotifyService } from '../../notify.service';

/** Ce qu'un geste d'une carte de la fiche produit met en jeu. */
export interface ProductGesture {
  /** Tenu vrai pendant l'envoi : un second clic ne part pas. */
  readonly busy: WritableSignal<boolean>;
  readonly notify: NotifyService;
  readonly success: string;
  /** Dit seulement si l'API ne nomme pas son refus. */
  readonly fallback: string;
  readonly gesture: () => Promise<void>;
  /** Appelé après le geste, abouti OU refusé : le produit est à relire. */
  readonly done: () => void;
}

/**
 * **Un geste d'une carte de la fiche produit** — la forme que la carte d'une
 * déclinaison a posée : un envoi à la fois, le refus de l'API montré tel quel
 * (`notify.refused`), et le produit relu dans tous les cas, puisqu'un refus
 * de publication peut avoir été écrit par quelqu'un d'autre entre-temps.
 */
export async function playProductGesture(play: ProductGesture): Promise<void> {
  if (play.busy()) {
    return;
  }
  play.busy.set(true);
  try {
    await play.gesture();
    play.notify.success(play.success);
  } catch (error) {
    play.notify.refused(error, play.fallback);
  } finally {
    play.busy.set(false);
    play.done();
  }
}
