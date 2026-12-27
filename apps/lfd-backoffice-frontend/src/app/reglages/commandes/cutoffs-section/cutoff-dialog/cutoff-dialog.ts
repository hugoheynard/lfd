import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { clockTimeSchema, type OrderCutoffView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldSelectComponent,
  type FoldPanelDefaults,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { OrderCutoffsService } from '../../order-cutoffs.service';

/** Charge d'ouverture : la limite générale à éditer, ou `null` pour la poser. */
export interface CutoffDialogData {
  readonly rule: OrderCutoffView | null;
}

/** Ce que propose le sélecteur « combien de jours avant ». */
const DAYS_BEFORE_CHOICES: readonly { readonly value: number; readonly label: string }[] = [
  { value: 0, label: 'Le jour même' },
  { value: 1, label: 'La veille' },
  { value: 2, label: "L'avant-veille" },
  { value: 3, label: '3 jours avant' },
  { value: 7, label: 'Une semaine avant' },
];

const DEFAULT_DAYS_BEFORE = 1;
const DEFAULT_TIME = '18:00';

/**
 * **L'heure limite générale** — le jour et l'heure, seuls. Le rattrapage a son
 * dialogue (`GraceDialog`) ; la route écrivant la règle entière, celui-ci relit
 * le rattrapage en base juste avant d'écrire, pour ne pas remettre une durée
 * qu'un collègue vient de changer.
 */
@Component({
  selector: 'app-cutoff-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldSelectComponent,
  ],
  templateUrl: './cutoff-dialog.html',
  styleUrl: './cutoff-dialog.scss',
})
export class CutoffDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'sm', surface: 'solid' };

  private readonly api = inject(OrderCutoffsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<boolean>>(FoldPanelRef);

  readonly data = input.required<CutoffDialogData>();

  protected readonly daysBeforeChoices = DAYS_BEFORE_CHOICES;
  protected readonly daysBefore = linkedSignal(
    () => this.data().rule?.daysBefore ?? DEFAULT_DAYS_BEFORE,
  );
  protected readonly time = linkedSignal(() => this.data().rule?.time ?? DEFAULT_TIME);
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly isCreate = computed(() => this.data().rule === null);
  protected readonly heading = computed(() =>
    this.isCreate() ? 'Poser la limite générale' : "Modifier l'heure limite",
  );

  /** La règle relue en une phrase : un `daysBefore` nu se lit à l'envers une fois sur deux. */
  protected readonly recap = computed(() => {
    const choice = DAYS_BEFORE_CHOICES.find((entry) => entry.value === this.daysBefore());
    const when = choice?.label.toLowerCase() ?? `${this.daysBefore()} jours avant`;
    return `Pour un retrait ou une livraison un jour donné, il faudra avoir commandé ${when} à ${this.time()}.`;
  });

  /** L'heure doit être un `HH:MM` réel — le même schéma que le serveur exigera. */
  protected readonly timeIsValid = computed(() => clockTimeSchema.safeParse(this.time()).success);
  protected readonly canSubmit = computed(() => this.timeIsValid() && !this.saving());

  protected onDaysBefore(value: string): void {
    this.daysBefore.set(Number(value));
  }

  protected onTime(event: Event): void {
    this.time.set((event.target as HTMLInputElement).value);
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      const current = await this.api.general();
      await this.api.define({
        pickupAddressId: null,
        weekday: null,
        daysBefore: this.daysBefore(),
        time: this.time(),
        graceMinutes: current?.graceMinutes ?? 0,
      });
      this.notify.success(
        this.isCreate() ? 'Limite générale posée.' : 'Limite générale mise à jour.',
      );
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "L'heure limite n'a pas pu être enregistrée."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
