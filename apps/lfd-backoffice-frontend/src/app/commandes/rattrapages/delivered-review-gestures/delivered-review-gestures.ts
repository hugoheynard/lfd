import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';
import type { DeliveredReviewNoteLineFiguresView } from '@lfd/contracts';
import { FoldBadgeComponent, FoldButtonComponent } from 'fold-ng';

import { euros } from '../../../comptabilite/invoice-dossier-format';
import type { HandedOverArticle } from '../handed-over-note';
import type { ReviewRowChange, ReviewRowInput } from '../delivered-review-input';
import {
  addGesture,
  changeGesture,
  gestureIncomplete,
  GESTURES_PER_ARTICLE_MAX,
  isGestureModified,
  removeGesture,
  type GestureChange,
  type GestureInput,
} from '../delivered-review-gestures';
import {
  gestureFiguresOf,
  gestureLabel,
  gestureReasonLabel,
} from '../delivered-review-gesture-wording';
import { DeliveredReviewGesture } from '../delivered-review-gesture/delivered-review-gesture';

/** D'où vient un geste, en mots ; `null` : ajouté ici, il n'a rien à dire. */
function originLabel(gesture: GestureInput): string | null {
  const { origin } = gesture;
  if (origin.kind === 'added') {
    return null;
  }
  const from = origin.kind === 'in_place' ? 'déjà sur le bon' : `repris d’${origin.orderNumber}`;
  return isGestureModified(gesture) ? `${from}, modifié` : from;
}

/**
 * **Les gestes commerciaux d'une ligne partie** : la phrase qui découpe le
 * parti, puis un geste par ligne de texte — combien, comment, pourquoi, d'où il
 * vient et ce qu'il facture. Un seul s'ouvre à la fois ; un geste incomplet
 * reste ouvert. Sans le droit du geste, la liste se lit, sans un bouton.
 */
@Component({
  selector: 'app-delivered-review-gestures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DeliveredReviewGesture, FoldBadgeComponent, FoldButtonComponent],
  templateUrl: './delivered-review-gestures.html',
  styleUrl: './delivered-review-gestures.scss',
  host: { '[attr.data-review-gestures]': 'article().sku' },
})
export class DeliveredReviewGestures {
  readonly article = input.required<HandedOverArticle>();
  readonly row = input.required<ReviewRowInput>();
  readonly figures = input<DeliveredReviewNoteLineFiguresView | null>(null);
  /** « 50 partis : 30 au prix normal, 10 offerts… » ; `null` tant que le serveur ne l'a pas dit. */
  readonly departed = input<string | null>(null);
  readonly canEdit = input(false);
  readonly disabled = input(false);
  readonly rowChange = output<ReviewRowChange>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** `last` : celui qu'on vient d'ajouter, dont la clé ne se connaît qu'une fois posé. */
  private readonly chosen = signal<number | 'last' | null>(null);

  /** Le geste ouvert : celui qu'on a choisi, sinon le premier à compléter. */
  protected readonly openKey = computed<number | null>(() => {
    if (!this.canEdit()) {
      return null;
    }
    const { gestures } = this.row();
    const chosen = this.chosen();
    const open =
      (chosen === 'last' ? gestures.at(-1) : gestures.find((gesture) => gesture.key === chosen)) ??
      gestures.find(gestureIncomplete);
    return open?.key ?? null;
  });
  protected readonly entries = computed(() =>
    this.row().gestures.map((gesture) => {
      const figures = gestureFiguresOf(gesture, this.figures());
      return {
        gesture,
        figures,
        label: gestureLabel(gesture, this.article().saleUnit),
        reason: gestureReasonLabel(gesture.reasonCode, gesture.reasonNote),
        origin: originLabel(gesture),
        // Ouvert et incomplet, son résumé ne dirait que des manques : le formulaire suffit.
        summary: this.openKey() !== gesture.key || !gestureIncomplete(gesture),
        fromElsewhere: gesture.origin.kind === 'moved',
        incomplete: this.canEdit() && gestureIncomplete(gesture),
        amount: figures === null ? null : `${euros(figures.amountCents)} HT`,
      };
    }),
  );
  protected readonly full = computed(() => this.row().gestures.length >= GESTURES_PER_ARTICLE_MAX);

  protected open(key: number | 'last'): void {
    this.chosen.set(key);
    this.focus('[data-review-gesture-quantity] input');
  }

  protected add(): void {
    this.rowChange.emit(addGesture);
    this.open('last');
  }

  protected change(key: number, change: GestureChange): void {
    // Complété en cours de frappe, il reste ouvert : c'est « Terminé » qui le replie.
    this.chosen.set(key);
    this.rowChange.emit((row) => changeGesture(row, key, change));
  }

  protected close(key: number): void {
    this.chosen.set(null);
    this.focus(`[data-review-gesture="${String(key)}"] [data-review-gesture-edit]`);
  }

  protected remove(key: number): void {
    this.chosen.set(null);
    this.rowChange.emit((row) => removeGesture(row, key));
    this.focus('[data-review-gesture-add]');
  }

  /** Le bouton pressé disparaît : le clavier reprend là où la suite se passe. */
  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
