import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type {
  FolieEventEventView,
  FolieEventPromoCodeView,
  FolieEventPromoTerms,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldDateComponent,
  FoldFieldsetComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTimeComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { centsOf } from '../data/amounts';
import { Gesture } from '../data/gesture';
import {
  isDiscount,
  isMaxUses,
  type PromoDraft,
  promoDraftOf,
  promoTermsOf,
  windowProblem,
} from '../data/promo-draft';
import { counted } from '../data/refund-labels';
import { SalesService } from '../data/sales.service';

export interface PromoCodePanelData {
  readonly event: FolieEventEventView;
  /** `null` : un code neuf. */
  readonly held: FolieEventPromoCodeView | null;
}

const KINDS: readonly FoldViewToggleOption[] = [
  { value: 'percent', label: 'En pourcentage' },
  { value: 'amount', label: 'En euros' },
];

/**
 * **Un code promo** : créer ou modifier. Ses lettres ne changent plus après la
 * création. Un refus du serveur reste dans le panneau, la saisie avec. Ferme
 * sur `true` quand quelque chose a changé.
 */
@Component({
  selector: 'app-fe-promo-code-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDateComponent,
    FoldFieldsetComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTimeComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './promo-code-panel.html',
  styleUrl: './promo-code-panel.scss',
})
export class PromoCodePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SalesService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();
  protected readonly kinds = KINDS;

  readonly data = input.required<PromoCodePanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly draft = linkedSignal(() => promoDraftOf(this.data().held, this.ticketTypes()));

  protected readonly held = computed(() => this.data().held);
  private readonly ticketTypes = computed(() => this.data().event.ticketTypes);
  protected readonly choices = computed(() =>
    this.ticketTypes().map(({ id, name, priceCents, hidden }) => ({
      id,
      label: `${name.fr} — ${formatCents(priceCents)}`,
      hint: hidden ? 'Tarif caché : il s’ouvre à qui saisit le code.' : undefined,
    })),
  );
  /** Combien de tarifs visés l'événement n'a plus. */
  private readonly goneCount = computed(() => {
    const ids = this.ticketTypes().map(({ id }) => id);
    return (this.held()?.ticketTypeIds ?? []).filter((id) => !ids.includes(id)).length;
  });
  protected readonly gone = computed(() => {
    const count = this.goneCount();
    return count === 0
      ? null
      : `${counted(count, 'tarif visé n’existe', 'tarifs visés n’existent')} plus dans cet événement : ${count > 1 ? 'ils seront retirés' : 'il sera retiré'} du code à l’enregistrement.`;
  });

  protected readonly windowProblem = computed(() => windowProblem(this.draft(), this.held()));
  private readonly terms = computed(() => promoTermsOf(this.draft(), this.held()));
  readonly canSubmit = computed(() => {
    const [held, terms] = [this.held(), this.terms()];
    if (terms === null || this.gesture.busy()) {
      return false;
    }
    return held === null ? this.draft().code.trim() !== '' : !sameTerms(held, terms);
  });

  protected readonly percentErrors = computed(() => {
    const { percent } = this.draft();
    return percent === null || isDiscount('percent', percent)
      ? []
      : [{ kind: 'percent', message: 'Un nombre entier de 1 à 99.' }];
  });
  protected readonly eurosErrors = computed(() => {
    const { euros } = this.draft();
    return euros.trim() === '' || isDiscount('amount', centsOf(euros) ?? 0)
      ? []
      : [{ kind: 'euros', message: 'Un montant en euros, au centime près : 5 ou 5,50.' }];
  });
  protected readonly maxUsesErrors = computed(() =>
    isMaxUses(this.draft().maxUses)
      ? []
      : [{ kind: 'max', message: 'Un nombre entier d’au moins 1, ou rien.' }],
  );

  set(change: Partial<PromoDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected setKind(value: string): void {
    this.set({ kind: value === 'amount' ? 'amount' : 'percent' });
  }

  target(id: string, checked: boolean): void {
    const kept = this.draft().ticketTypeIds.filter((one) => one !== id);
    this.set({ ticketTypeIds: checked ? [...kept, id] : kept });
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [held, terms, eventId] = [this.held(), this.terms(), this.data().event.id];
    if (!this.canSubmit() || terms === null) {
      return;
    }
    const code = this.draft().code.trim();
    const done = await this.gesture.run('Le code n’a pas pu être enregistré : réessayez.', () =>
      held === null
        ? this.api.declarePromoCode(eventId, { code, ...terms })
        : this.api.revisePromoCode(eventId, held.id, terms),
    );
    if (done) {
      this.notify.success(held === null ? 'Code créé.' : `Code ${held.code} enregistré.`);
      this.ref.close(true);
    }
  }
}

/** L'ordre des tarifs visés ne compte pas. */
function sameTerms(held: FolieEventPromoTerms, next: FolieEventPromoTerms): boolean {
  return (
    held.percentOff === next.percentOff &&
    held.amountOffCents === next.amountOffCents &&
    held.maxUses === next.maxUses &&
    held.validFrom === next.validFrom &&
    held.validUntil === next.validUntil &&
    [...held.ticketTypeIds].sort().join() === [...next.ticketTypeIds].sort().join()
  );
}
