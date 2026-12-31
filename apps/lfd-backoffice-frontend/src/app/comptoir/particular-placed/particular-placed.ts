import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CounterParticularPlacedOrderResponse } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import { FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent } from 'fold-ng';

/** Ce que rend une passation, l'une ou l'autre : la valeur offerte quand elle l'est. */
export interface PlacedParticularOrder extends CounterParticularPlacedOrderResponse {
  readonly offeredTotalCents?: number;
  /** Où l'argent est ou sera pris, dit à la confirmation. */
  readonly settlementMention?: string;
}

/** La commande d'un particulier est passée : son numéro, son total, et la suite. */
@Component({
  selector: 'app-particular-placed',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent, RouterLink],
  templateUrl: './particular-placed.html',
  styleUrl: './particular-placed.scss',
})
export class ParticularPlaced {
  readonly order = input.required<PlacedParticularOrder>();
  /** « Client suivant ». */
  readonly next = output();
  /** « Terminer ». */
  readonly finished = output();
  protected readonly cents = formatCents;
}
