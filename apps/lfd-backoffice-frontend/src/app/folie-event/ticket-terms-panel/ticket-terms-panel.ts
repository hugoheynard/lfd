import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieEventEventView, FolieEventTicketTypeView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { rateLabel } from '../data/ledger-draft';
import {
  amountErrors,
  optionalCentsOf,
  optionalEurosText,
  optionalRateOf,
  optionalRateText,
  rateErrors,
  ticketTypeInputsOf,
} from '../data/sale-draft';
import { TicketedEventsService } from '../data/ticketed-events.service';

export interface TicketTermsPanelData {
  readonly event: FolieEventEventView;
  /** Le tarif réglé, l'un de ceux de l'événement. */
  readonly type: FolieEventTicketTypeView;
}

interface TermsDraft {
  readonly rate: string;
  readonly floor: string;
  readonly ceiling: string;
  readonly hidden: boolean;
}

/**
 * **Le taux, les bornes et la visibilité d'un tarif.** L'API reçoit la liste
 * entière des tarifs : les autres repartent tels quels, sinon ils seraient
 * archivés. Ferme sur `true` quand c'est enregistré.
 */
@Component({
  selector: 'app-fe-ticket-terms-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './ticket-terms-panel.html',
  styleUrl: './ticket-terms-panel.scss',
})
export class TicketTermsPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<TicketTermsPanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly draft = linkedSignal(() => draftOf(this.data().type));

  protected readonly rateErrors = rateErrors;
  protected readonly amountErrors = amountErrors;
  protected readonly rateHint = computed(() => {
    const rate = this.data().event.payment.vatRatePercent;
    return rate === null
      ? 'Vide : celui de l’événement, qui n’en a pas encore.'
      : `Vide : celui de l’événement, ${rateLabel(rate)} %.`;
  });

  private readonly terms = computed(() => {
    const { rate, floor, ceiling, hidden } = this.draft();
    const vatRatePercent = optionalRateOf(rate);
    const floorCents = optionalCentsOf(floor);
    const ceilingCents = optionalCentsOf(ceiling);
    return vatRatePercent === undefined || floorCents === undefined || ceilingCents === undefined
      ? null
      : { vatRatePercent, floorCents, ceilingCents, hidden };
  });
  readonly canSubmit = computed(() => {
    const terms = this.terms();
    const { type } = this.data();
    return (
      !this.gesture.busy() &&
      terms !== null &&
      (terms.vatRatePercent !== type.vatRatePercent ||
        terms.floorCents !== type.floorCents ||
        terms.ceilingCents !== type.ceilingCents ||
        terms.hidden !== type.hidden)
    );
  });

  set(change: Partial<TermsDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const terms = this.terms();
    if (!this.canSubmit() || terms === null) {
      return;
    }
    const { event, type } = this.data();
    const ticketTypes = ticketTypeInputsOf(event).map((held) =>
      held.id === type.id ? { ...held, ...terms } : held,
    );
    const done = await this.gesture.run('Le tarif n’a pas pu être enregistré.', () =>
      this.api.setTicketTypes(event.id, { version: event.version, ticketTypes }),
    );
    if (done) {
      this.notify.success(`Tarif « ${type.name.fr} » enregistré.`);
      this.ref.close(true);
    }
  }
}

function draftOf(type: FolieEventTicketTypeView): TermsDraft {
  return {
    rate: optionalRateText(type.vatRatePercent),
    floor: optionalEurosText(type.floorCents),
    ceiling: optionalEurosText(type.ceilingCents),
    hidden: type.hidden,
  };
}
