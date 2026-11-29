import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import type {
  DeliveredCorrectionLineView,
  DeliveredCorrectionPreviewView,
  DeliveredCorrectionReasonCode,
  ProposeDeliveredCorrectionPayload,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
  type FoldTableColumn,
} from 'fold-ng';

import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { AdjustmentReasonDraft } from '../../adjustment-reason-draft';
import { PROPOSAL_GESTURE_WORDS } from '../../adjustment-proposal-wording';
import {
  DELIVERED_CORRECTION_REASON_OPTIONS,
  deliveredFieldHint,
  quantityFieldLabel,
} from '../../delivered-adjustment-wording';
import type { DeliveredGestureDialogData } from '../../delivered-gesture';
import { type HandedOverArticle, type HandedOverNote } from '../../handed-over-note';
import { HandedOverNoteService } from '../../handed-over-note.service';
import { euros } from '../../invoice-dossier-format';
import { KeyedPreview } from '../../keyed-preview';

type Correctable = Extract<DeliveredCorrectionPreviewView, { kind: 'correctable' }>;

const LINE_COLUMNS: readonly FoldTableColumn<DeliveredCorrectionLineView>[] = [
  { key: 'article', label: 'Article', value: (line) => line.productName },
  {
    key: 'before',
    label: 'Remis',
    numeric: true,
    value: (line) => saleQuantityLabel(line.quantityBefore, line.saleUnit),
  },
  {
    key: 'after',
    label: 'Corrigé',
    numeric: true,
    value: (line) => saleQuantityLabel(line.quantityAfter, line.saleUnit),
  },
  {
    key: 'totalBefore',
    label: 'HT remis',
    numeric: true,
    value: (line) => euros(line.lineTotalBeforeCents),
  },
  {
    key: 'totalAfter',
    label: 'HT corrigé',
    numeric: true,
    value: (line) => euros(line.lineTotalAfterCents),
  },
];

/**
 * **« Corriger le livré »** d'un bon remis (plan `plan-pointage-avant-facture.md`,
 * §§ 33 et 34) : chaque article de la commande avec ce qui est vraiment parti,
 * pré-rempli au bon remis, le motif, sa précision, et l'aperçu — le bon remis
 * et le bon corrigé ligne à ligne, le facturable avant et après — ou le refus
 * tel que le serveur le rédige.
 *
 * L'aperçu se lit à la demande : une quantité changée le fait disparaître, et
 * une réponse arrivée après un autre changement est jetée. « Proposer »
 * envoie le `seen` de l'aperçu affiché, sous une clé tirée du contenu du
 * geste. Rien n'est corrigé ici : une autre personne valide.
 */
@Component({
  selector: 'app-delivered-correction-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './delivered-correction-dialog.html',
  styleUrl: './delivered-correction-dialog.scss',
})
export class DeliveredCorrectionDialog
  implements FoldPanelContent<DeliveredGestureDialogData>, OnInit
{
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'lg', surface: 'solid' };

  readonly data = input.required<DeliveredGestureDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly notes = inject(HandedOverNoteService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  protected readonly reasonOptions = DELIVERED_CORRECTION_REASON_OPTIONS;
  protected readonly lineColumns = LINE_COLUMNS;
  protected readonly lineKey = (line: DeliveredCorrectionLineView): string => line.sku;
  protected readonly guard = PROPOSAL_GESTURE_WORDS.delivered_correction.guard;
  protected readonly reason = new AdjustmentReasonDraft<DeliveredCorrectionReasonCode>();

  protected readonly note = signal<HandedOverNote | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  /** Ce qui est vraiment parti, par article ; `null` : champ vidé. */
  private readonly quantities = signal<ReadonlyMap<string, number | null>>(new Map());
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly subtitle = computed(
    () => `${this.data().orderNumber} — ${this.data().payerName}`,
  );
  protected readonly intro = computed(() => {
    const number = this.note()?.noteNumber ?? null;
    return number === null
      ? 'Aucun bon remis n’est lu : les quantités commandées sont pré-remplies.'
      : `Ce qui est vraiment parti, article par article — pré-rempli au bon remis ${number}.`;
  });

  /** Le livré saisi, dans l'ordre de la commande ; `null` s'il manque une quantité ou en dépasse une. */
  private readonly departing = computed(() => {
    const articles = this.note()?.articles ?? [];
    const departing: { sku: string; quantity: number }[] = [];
    for (const article of articles) {
      const quantity = this.quantities().get(article.sku) ?? null;
      if (quantity === null || quantity < 0 || quantity > article.ordered) {
        return null;
      }
      departing.push({ sku: article.sku, quantity });
    }
    return departing.length === 0 ? null : departing;
  });
  private readonly previewKey = computed(() => {
    const departing = this.departing();
    return departing === null ? null : JSON.stringify(departing);
  });
  protected readonly preview = new KeyedPreview<DeliveredCorrectionPreviewView>(this.previewKey);

  protected readonly correctable = computed<Correctable | null>(() => {
    const view = this.preview.view();
    return view?.kind === 'correctable' ? view : null;
  });
  protected readonly refused = computed(() => {
    const view = this.preview.view();
    return view?.kind === 'refused' ? view.message : null;
  });
  protected readonly billableBefore = computed(() => {
    const view = this.correctable();
    return view === null ? '' : `${euros(view.seen.billableBeforeCents)} TTC`;
  });
  protected readonly billableAfter = computed(() => {
    const view = this.correctable();
    return view === null ? '' : `${euros(view.seen.billableAfterCents)} TTC`;
  });

  protected readonly canPreview = computed(
    () => this.departing() !== null && !this.preview.previewing() && !this.saving(),
  );
  protected readonly canSubmit = computed(
    () =>
      this.correctable() !== null &&
      this.reason.complete() &&
      !this.preview.previewing() &&
      !this.saving(),
  );

  // Pas au constructeur : `data` n'est posé qu'après.
  ngOnInit(): void {
    void this.load();
  }

  /** Lit la commande et son bon remis ; pré-remplit chaque article à sa quantité remise. */
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const note = await this.notes.read(this.data().orderId);
      this.note.set(note);
      this.quantities.set(new Map(note.articles.map((a) => [a.sku, a.handedOver])));
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Le bon remis de cette commande est illisible.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected labelOf(article: HandedOverArticle): string {
    return quantityFieldLabel(article.productName, article.saleUnit);
  }

  protected hintOf(article: HandedOverArticle): string {
    return deliveredFieldHint(article.ordered, article.handedOver, article.saleUnit);
  }

  protected quantityOf(sku: string): number | null {
    return this.quantities().get(sku) ?? null;
  }

  protected setQuantity(sku: string, quantity: number | null): void {
    this.quantities.update((current) => new Map(current).set(sku, quantity));
  }

  protected async readPreview(): Promise<void> {
    const departing = this.departing();
    if (departing === null) {
      return;
    }
    const orderId = this.data().orderId;
    await this.preview.read(
      () => this.api.previewDeliveredCorrection(orderId, departing),
      'L’aperçu n’a pas pu être lu.',
    );
  }

  /** « Proposer » : le `seen` de l'aperçu affiché, sous la clé de ce geste précis. */
  protected async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSubmit()) {
      return;
    }
    const orderId = this.data().orderId;
    const subject = `delivered_correction|${orderId}|${JSON.stringify(payload)}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.proposeDeliveredCorrection(orderId, payload, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'La correction n’a pas pu être proposée.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  private payload(): ProposeDeliveredCorrectionPayload | null {
    const departing = this.departing();
    const view = this.correctable();
    const reasonCode = this.reason.code();
    if (departing === null || view === null || reasonCode === null) {
      return null;
    }
    return { departing, reasonCode, reason: this.reason.text().trim(), seen: view.seen };
  }
}
