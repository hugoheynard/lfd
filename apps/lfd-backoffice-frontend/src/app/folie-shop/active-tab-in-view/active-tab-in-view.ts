import { afterNextRender, Directive, ElementRef, inject, input } from '@angular/core';

/**
 * **L'onglet ouvert est à l'écran dès l'arrivée.** Au téléphone, une rangée
 * d'onglets fold défile en largeur et part toujours de la gauche : le dernier
 * onglet, ouvert, serait hors de l'écran. On le centre, sans animation, et sans
 * faire défiler la page.
 */
@Directive({ selector: 'fold-view-nav[appActiveTabInView]' })
export class ActiveTabInView {
  private readonly bar = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Le rang de l'onglet ouvert ; `-1` : aucun. */
  readonly appActiveTabInView = input.required<number>();

  constructor() {
    afterNextRender(() => this.center());
  }

  private center(): void {
    const tab = this.bar.querySelectorAll('a, button')[this.appActiveTabInView()];
    if (tab === undefined) {
      return;
    }
    const [seen, place] = [this.bar.getBoundingClientRect(), tab.getBoundingClientRect()];
    this.bar.scrollLeft += place.left - seen.left - (seen.width - place.width) / 2;
  }
}
