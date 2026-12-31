import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { StaffSettlement } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldInputComponent,
  FoldSelectComponent,
} from 'fold-ng';

import {
  EXTERNAL_ORDER_NUMBER_HINT,
  EXTERNAL_ORDER_NUMBER_LABEL,
} from '../../../external-order-number';
import { AcheminementCommande } from '../../acheminement-commande/acheminement-commande';
import type { FulfillmentChoice } from '../../acheminement-commande/fulfillment-choice';
import { buyerName } from '../../buyer-name';
import { todayLabelOf } from '../../immediate-pickup';
import { PanierSettlement } from '../panier-settlement/panier-settlement';
import type { PanierEntry } from '../state/panier-entry';
import type { PanierInputs } from '../state/panier-inputs';
import type { PanierSettlementRules } from '../state/panier-settlement-rules';

/** Les réglages d'une commande pro : pour qui, comment et quand, et son règlement. */
@Component({
  selector: 'app-panier-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AcheminementCommande,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldInputComponent,
    FoldSelectComponent,
    PanierSettlement,
  ],
  templateUrl: './panier-settings.html',
  styleUrl: './panier-settings.scss',
})
export class PanierSettings {
  readonly inputs = input.required<PanierInputs>();
  readonly entry = input.required<PanierEntry>();
  readonly rules = input.required<PanierSettlementRules>();
  /** Au téléphone : la note s'ouvre sur un geste, et l'aide de l'interlocuteur se tait. */
  readonly handheld = input.required<boolean>();
  /** L'acheminement ou le règlement a changé : ce qu'on s'apprêtait à confirmer aussi. */
  readonly decided = output();

  protected readonly draft = computed(() => this.inputs().draft());
  protected readonly noteOpen = signal(false);
  protected readonly nameOf = buyerName;
  protected readonly referenceLabel = EXTERNAL_ORDER_NUMBER_LABEL;
  protected readonly referenceHint = EXTERNAL_ORDER_NUMBER_HINT;
  /** « aujourd’hui, dimanche 29 novembre » — le jour imposé, dit au lieu d'être choisi. */
  protected readonly todayLabel = todayLabelOf(new Date());

  /** Retrait ou livraison : la date demandée ne désigne pas la même chose. */
  protected readonly dateLabel = computed(() =>
    this.entry().fulfillment().method === 'delivery'
      ? 'Livraison souhaitée le'
      : 'Retrait souhaité le',
  );

  private readonly dateInput = viewChild<ElementRef<HTMLInputElement>>('dateInput');

  /** Met le curseur sur le jour. */
  focusDate(): void {
    this.dateInput()?.nativeElement.focus();
  }

  /** Une date tapée est un choix : elle cesse d'être une proposition. */
  protected onDate(value: string): void {
    this.draft().requestedDate.set(value);
    this.draft().dateProposed.set(false);
  }

  protected onFulfillment(choice: FulfillmentChoice): void {
    this.draft().fulfillment.set(choice);
    this.decided.emit();
  }

  protected onOfferDelivery(offered: boolean): void {
    this.draft().offerDelivery.set(offered);
    this.decided.emit();
  }

  protected onSettlement(value: StaffSettlement): void {
    this.draft().chooseSettlement(value);
    this.decided.emit();
  }
}
