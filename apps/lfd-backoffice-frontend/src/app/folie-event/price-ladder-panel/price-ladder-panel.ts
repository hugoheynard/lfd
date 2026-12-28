import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type {
  FolieEventEventView,
  FolieEventTicketTypeView,
  SetFolieEventPriceStepsPayload,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTimeComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { centsOf } from '../data/amounts';
import { Gesture } from '../data/gesture';
import {
  manualStep,
  NEW_STEP,
  savedStepInputs,
  type StepDraft,
  stepDraftsOf,
  stepInputsOf,
  type StepTrigger,
} from '../data/price-steps';
import { amountErrors } from '../data/sale-draft';
import { SalesService } from '../data/sales.service';

export interface PriceLadderPanelData {
  readonly event: FolieEventEventView;
  /** Le tarif réglé, l'un de ceux de l'événement. Jamais un tarif gratuit. */
  readonly type: FolieEventTicketTypeView;
}

const TRIGGERS: readonly { value: StepTrigger; label: string }[] = [
  { value: 'rank', label: 'À partir d’un nombre de billets' },
  { value: 'date', label: 'À partir d’une date' },
];

/**
 * **L'échelle de prix d'un tarif**, et le changement de prix immédiat. Deux
 * gestes séparés : changer le prix maintenant renvoie les marches enregistrées,
 * jamais celles qu'on est en train d'écrire. Le prix changé à la main ne repart
 * pas avec les marches : l'API le garde tant qu'on ne reprend pas l'échelle.
 * Ferme sur `true` quand c'est enregistré.
 */
@Component({
  selector: 'app-fe-price-ladder-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTimeComponent,
  ],
  templateUrl: './price-ladder-panel.html',
  styleUrl: './price-ladder-panel.scss',
})
export class PriceLadderPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'lg' };

  private readonly api = inject(SalesService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly ladderGesture = new Gesture();
  protected readonly manualGesture = new Gesture();
  protected readonly triggers = TRIGGERS;
  protected readonly amountErrors = amountErrors;

  readonly data = input.required<PriceLadderPanelData>();
  /** Les marches en cours de saisie — publiques pour que la spec joue le geste. */
  readonly drafts = linkedSignal(() => stepDraftsOf(this.data().type));
  readonly newPrice = signal('');

  protected readonly basePrice = computed(() => formatCents(this.data().type.priceCents));
  private readonly manual = computed(() => manualStep(this.data().type));
  protected readonly manualPrice = computed(() => {
    const step = this.manual();
    return step === null ? null : formatCents(step.priceCents);
  });
  protected readonly busy = computed(() => this.ladderGesture.busy() || this.manualGesture.busy());
  protected readonly ladderChanged = computed(
    () => JSON.stringify(this.drafts()) !== JSON.stringify(stepDraftsOf(this.data().type)),
  );
  readonly canSaveLadder = computed(
    () => !this.busy() && this.ladderChanged() && stepInputsOf(this.drafts()) !== null,
  );
  /** Le même prix à la main ne changerait rien. */
  readonly canChangeNow = computed(() => {
    const cents = centsOf(this.newPrice());
    return !this.busy() && cents !== null && cents !== this.manual()?.priceCents;
  });
  protected readonly confirmation = computed(() => {
    const cents = centsOf(this.newPrice());
    return cents === null
      ? 'Saisissez d’abord le nouveau prix.'
      : `Le prix passe tout de suite à ${formatCents(cents)}. Les places gardées et les billets vendus gardent le leur.`;
  });

  add(): void {
    this.drafts.update((drafts) => [...drafts, NEW_STEP]);
  }

  remove(index: number): void {
    this.drafts.update((drafts) => drafts.filter((_, i) => i !== index));
  }

  /** D'un rang vers le haut. */
  raise(index: number): void {
    this.drafts.update((drafts) => {
      const [above, moved] = [drafts[index - 1], drafts[index]];
      return above === undefined || moved === undefined
        ? drafts
        : drafts.map((draft, i) => (i === index - 1 ? moved : i === index ? above : draft));
    });
  }

  set(index: number, change: Partial<StepDraft>): void {
    this.drafts.update((drafts) =>
      drafts.map((draft, i) => (i === index ? { ...draft, ...change } : draft)),
    );
  }

  protected close(): void {
    this.ref.close();
  }

  async saveLadder(): Promise<void> {
    const steps = stepInputsOf(this.drafts());
    if (this.canSaveLadder() && steps !== null) {
      await this.send(this.ladderGesture, 'Échelle de prix enregistrée.', {
        steps,
        manualPriceCents: null,
      });
    }
  }

  async changeNow(): Promise<void> {
    const manualPriceCents = centsOf(this.newPrice());
    if (this.canChangeNow() && manualPriceCents !== null) {
      await this.send(this.manualGesture, 'Prix changé.', {
        steps: savedStepInputs(this.data().type),
        manualPriceCents,
      });
    }
  }

  async backToLadder(): Promise<void> {
    if (!this.busy() && this.manual() !== null) {
      await this.send(this.manualGesture, 'L’échelle de prix a repris.', {
        steps: savedStepInputs(this.data().type),
        manualPriceCents: null,
        backToLadder: true,
      });
    }
  }

  private async send(
    gesture: Gesture,
    success: string,
    change: Omit<SetFolieEventPriceStepsPayload, 'version'>,
  ): Promise<void> {
    const { event, type } = this.data();
    const done = await gesture.run('Le prix n’a pas pu être enregistré.', () =>
      this.api.setPriceSteps(event.id, type.id, { version: event.version, ...change }),
    );
    if (done) {
      this.notify.success(success);
      this.ref.close(true);
    }
  }
}
