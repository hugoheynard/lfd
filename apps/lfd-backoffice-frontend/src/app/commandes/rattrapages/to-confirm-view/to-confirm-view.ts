import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { FoldElementTitleComponent } from 'fold-ng';

import { OpenStopsTab } from '../../../comptabilite/rattrapages/open-stops-tab/open-stops-tab';
import { UnconfirmedDeliveriesTab } from '../unconfirmed-deliveries-tab/unconfirmed-deliveries-tab';

/**
 * **Commandes › À constater** (`plan-rattrapages-dans-commandes.md`, lot R3) :
 * les commandes servies dont personne n'a constaté le retrait, puis, dessous,
 * les arrêts ouverts des tournées parties. Une livraison qui a été sur une
 * tournée se rattrape par l'arrêt de sa tournée : son lien fait défiler
 * jusqu'aux arrêts, sur la même page.
 */
@Component({
  selector: 'app-to-confirm-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldElementTitleComponent, OpenStopsTab, UnconfirmedDeliveriesTab],
  templateUrl: './to-confirm-view.html',
  styleUrl: './to-confirm-view.scss',
})
export class ToConfirmView {
  /** Le client cherché dans le bandeau de la liste. */
  readonly search = input('');
  /** Ce qui attend : le compte de l'onglet. */
  readonly countChange = output<number>();

  private readonly stops = viewChild.required<ElementRef<HTMLElement>>('stops');

  protected showStops(): void {
    this.stops().nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
