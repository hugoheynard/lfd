import {
  afterNextRender,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  type InputSignal,
  type Type,
} from '@angular/core';
import { FoldPanelHostService, type FoldPanelRef } from 'fold-ng';

/** Ce que la page dit d'une commande envoyée : passée, à revalider ou refusée. */
const OUTCOME = '[data-placed], [data-supply-placed], [data-total-changed], [data-place-error]';

/**
 * **Le panier en tiroir**, sur un écran étroit, pour tout client. Il ne passe pas la commande : il ferme en
 * le demandant, et c'est la page qui l'envoie et dit ce qu'il en est. Il se ferme avec
 * elle. À créer dans son contexte d'injection.
 */
export class CartDrawer<D, R> {
  private readonly panels = inject(FoldPanelHostService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private drawer: FoldPanelRef<R> | null = null;

  /** @param panel le panneau de cette clientèle : il ferme en rendant ce qu'il demande. */
  constructor(private readonly panel: Type<{ readonly data: InputSignal<D> }>) {
    inject(DestroyRef).onDestroy(() => {
      this.close();
    });
  }

  /** Ouvre le tiroir ; vrai quand il se ferme en demandant de passer la commande. */
  async asksToPlace(data: D): Promise<boolean> {
    // Toujours par le bas, et opaque : un formulaire long ne se lit pas par-dessus la page.
    const drawer = this.panels.open<D, R>(this.panel, { side: 'bottom', surface: 'solid', data });
    this.drawer = drawer;
    const asked = await drawer.closed;
    this.drawer = null;
    return asked !== undefined;
  }

  close(): void {
    this.drawer?.close();
  }

  /** Le tiroir refermé, ce que dit la page peut être plus haut que l'écran : on y ramène. */
  showOutcome(): void {
    afterNextRender(
      () => {
        const said = this.host.nativeElement.querySelector<HTMLElement>(OUTCOME);
        if (typeof said?.scrollIntoView === 'function') {
          said.scrollIntoView({ block: 'center' });
        }
      },
      { injector: this.injector },
    );
  }
}
