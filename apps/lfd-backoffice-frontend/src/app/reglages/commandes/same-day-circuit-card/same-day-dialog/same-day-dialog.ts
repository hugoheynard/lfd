import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import {
  type OrderCutoffSettingsPatch,
  type OrderCutoffSettingsView,
  type SameDayProWithoutCredit,
  type SameDayPublicSelection,
  SHELF_HOLD_MINUTES_MAX,
  SHELF_HOLD_MINUTES_MIN,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelDefaults,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { OrderCutoffSettingsService } from '../../order-cutoff-settings.service';
import { SameDaySelection } from '../../same-day-selection/same-day-selection';
import { WITHOUT_CREDIT_OPTIONS } from '../same-day-words';

/** Charge d'ouverture : le réglage servi. */
export interface SameDayDialogData {
  readonly settings: OrderCutoffSettingsView;
}

/** Le brouillon du dialogue ; la durée vaut `null` quand le champ est vidé. */
interface CircuitDraft {
  readonly sameDayPublicAllowed: boolean;
  /** Ce que les particuliers commandent pour aujourd'hui ; `null` : tout. */
  readonly sameDayPublicSelection: SameDayPublicSelection | null;
  readonly sameDayProAllowed: boolean;
  readonly sameDayProOnline: boolean;
  readonly sameDayProWithoutCredit: SameDayProWithoutCredit;
  readonly shelfHoldMinutes: number | null;
}

/** Les clés simples, dans l'ordre de l'écran. */
const DRAFT_KEYS = [
  'sameDayPublicAllowed',
  'sameDayProAllowed',
  'sameDayProOnline',
  'sameDayProWithoutCredit',
  'shelfHoldMinutes',
] as const satisfies readonly (keyof CircuitDraft)[];

/** Ce que les particuliers peuvent commander pour aujourd'hui. */
type PublicScope = 'everything' | 'selection';
const PUBLIC_SCOPE_OPTIONS = [
  { value: 'everything', label: 'Tout ce qu’ils peuvent commander' },
  { value: 'selection', label: 'Seulement une sélection' },
] as const satisfies readonly { value: PublicScope; label: string }[];

const EMPTY_SELECTION: SameDayPublicSelection = { operationKeys: [], skus: [] };

/**
 * **Commander pour aujourd'hui** — les réglages du jour même, d'un seul envoi :
 * ils se répondent (la sélection ne vaut que si les particuliers commandent le
 * jour même). Seules les clés changées partent ; le serveur refuse une durée
 * hors bornes (400).
 */
@Component({
  selector: 'app-same-day-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    SameDaySelection,
  ],
  templateUrl: './same-day-dialog.html',
  styleUrl: './same-day-dialog.scss',
})
export class SameDayDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  private readonly api = inject(OrderCutoffSettingsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<OrderCutoffSettingsView>>(FoldPanelRef);

  readonly data = input.required<SameDayDialogData>();

  protected readonly publicScopeOptions = PUBLIC_SCOPE_OPTIONS;
  protected readonly withoutCreditOptions = WITHOUT_CREDIT_OPTIONS;
  protected readonly holdMin = SHELF_HOLD_MINUTES_MIN;
  protected readonly holdMax = SHELF_HOLD_MINUTES_MAX;

  protected readonly draft = linkedSignal<CircuitDraft>(() => draftOf(this.data().settings));
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** Ce qui diffère du réglage servi — seules ces clés partent. */
  protected readonly patch = computed<OrderCutoffSettingsPatch | null>(() => {
    const served = this.data().settings;
    const draft = this.draft();
    const differs = (key: (typeof DRAFT_KEYS)[number]): boolean =>
      draft[key] !== null && draft[key] !== served[key];
    const selection = draft.sameDayPublicSelection;
    const selectionDiffers = !sameSelection(selection, served.sameDayPublicSelection ?? null);
    if (!DRAFT_KEYS.some(differs) && !selectionDiffers) {
      return null;
    }
    const hold = draft.shelfHoldMinutes;
    return {
      ...(differs('sameDayPublicAllowed') && { sameDayPublicAllowed: draft.sameDayPublicAllowed }),
      ...(selectionDiffers && {
        sameDayPublicSelection:
          selection === null
            ? null
            : { operationKeys: [...selection.operationKeys], skus: [...selection.skus] },
      }),
      ...(differs('sameDayProAllowed') && { sameDayProAllowed: draft.sameDayProAllowed }),
      ...(differs('sameDayProOnline') && { sameDayProOnline: draft.sameDayProOnline }),
      ...(differs('sameDayProWithoutCredit') && {
        sameDayProWithoutCredit: draft.sameDayProWithoutCredit,
      }),
      ...(hold !== null && differs('shelfHoldMinutes') && { shelfHoldMinutes: hold }),
    };
  });

  /** Une durée vidée ou une sélection vide ne s'enregistre pas : le serveur la refuse. */
  protected readonly canSubmit = computed(
    () =>
      this.patch() !== null &&
      this.draft().shelfHoldMinutes !== null &&
      !isEmpty(this.draft().sameDayPublicSelection) &&
      !this.saving(),
  );

  protected readonly publicScope = computed<PublicScope>(() =>
    this.draft().sameDayPublicSelection === null ? 'everything' : 'selection',
  );

  /** Change une clé du brouillon. */
  protected set<K extends keyof CircuitDraft>(key: K, value: CircuitDraft[K]): void {
    this.draft.update((draft) => ({ ...draft, [key]: value }));
  }

  /** Tout, ou une sélection : revenir à la sélection rend celle qui est enregistrée. */
  protected setPublicScope(scope: PublicScope): void {
    this.set(
      'sameDayPublicSelection',
      scope === 'everything'
        ? null
        : (this.data().settings.sameDayPublicSelection ?? EMPTY_SELECTION),
    );
  }

  /** Envoie ce qui a changé, relit et rend le réglage. Un refus garde le brouillon. */
  protected async submit(): Promise<void> {
    const patch = this.patch();
    if (patch === null || !this.canSubmit()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.api.update(patch);
      const view = await this.api.read();
      this.notify.success('Jour même mis à jour.');
      this.ref.close(view);
    } catch (error) {
      this.refusal.set(
        httpErrorMessage(error, 'Les réglages du jour même n’ont pas pu être enregistrés.'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}

function draftOf(view: OrderCutoffSettingsView): CircuitDraft {
  return {
    sameDayPublicAllowed: view.sameDayPublicAllowed,
    sameDayPublicSelection: view.sameDayPublicSelection ?? null,
    sameDayProAllowed: view.sameDayProAllowed,
    sameDayProOnline: view.sameDayProOnline,
    sameDayProWithoutCredit: view.sameDayProWithoutCredit,
    shelfHoldMinutes: view.shelfHoldMinutes,
  };
}

function isEmpty(selection: SameDayPublicSelection | null): boolean {
  return selection !== null && selection.operationKeys.length === 0 && selection.skus.length === 0;
}

function sameSelection(
  a: SameDayPublicSelection | null,
  b: SameDayPublicSelection | null,
): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return sameSet(a.operationKeys, b.operationKeys) && sameSet(a.skus, b.skus);
}

/** Une sélection n'a pas d'ordre. */
function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value) => b.includes(value));
}
