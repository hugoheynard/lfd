import { afterNextRender, effect, inject, Injector, type Signal } from "@angular/core";

/**
 * **Le clavier ne se perd pas après un geste.** Un bouton désactivé pendant
 * l'envoi, ou disparu avec sa ligne, rend le focus à la page : on le redonne à
 * `target`. Un focus posé ailleurs entre-temps n'est jamais repris.
 */
export function keepFocus(busy: Signal<boolean>, target: () => HTMLElement | SVGElement | null) {
  const injector = inject(Injector);
  let wasBusy = false;
  effect(() => {
    const isBusy = busy();
    if (wasBusy && !isBusy) {
      afterNextRender(
        () => {
          const { activeElement, body } = document;
          if (activeElement === null || activeElement === body) {
            target()?.focus({ preventScroll: true });
          }
        },
        { injector },
      );
    }
    wasBusy = isBusy;
  });
}
