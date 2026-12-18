import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldMeterComponent,
  type FoldMeterSegment,
} from 'fold-ng';

import type { WorkshopBatch, WorkshopLine, WorkshopShortcutView } from '@lfd/backoffice-contracts';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';

import { lineBadge } from '../../../supervision/quality-badges';
import { BatchChips } from '../batch-chips/batch-chips';
import {
  beforeLabel,
  clockLabel,
  type TrancheLabels,
  currentStep,
  isLate,
  lateMinutes,
  stepRemaining,
  steps,
} from '../rules/workshop-deadlines';
import type { LinePending } from '../outbox/workshop-outbox';
import { SaleQuantityPipe } from '../../../shared/sale-quantity/sale-quantity.pipe';
import { WorkshopKeypadOpener } from '../openers/workshop-keypad-opener';
import { OptionMention } from '../../option-mention/option-mention';

/** Paliers par rangée de la barre, au plus. */
const STEPS_PER_ROW = 2;

/**
 * L'échelle commune des segments. fold-meter donne à un segment une largeur
 * proportionnelle à son `max` : un petit palier à côté d'un gros tombait au
 * plancher de 96 px et coupait son libellé (« 143 avant 7 h », 2026-10-28).
 * Rapportés à la même échelle, les deux segments d'une rangée sont égaux ; la
 * quantité reste écrite dans le libellé.
 */
const SEGMENT_SCALE = 100;

/**
 * **Une ligne de la fiche, vue par produit** (plan
 * `documentation/fournil/la-fiche-d-atelier.md` §4.2–4.7).
 *
 * À gauche, le **reste du palier en cours** en gros, son heure et le total ; au
 * milieu, le nom, le contenant et les pastilles (retard, ce qui presse,
 * contrôle) ; puis la barre à paliers ; à droite, « + 1 plaque » — le geste
 * principal — et « Saisir », qui ouvre le pavé.
 *
 * 🔴 **Un seul gabarit pour les deux supports** : c'est la feuille de style du
 * parent qui range (jetons `--fa-*`), jamais une branche du template.
 *
 * **La ligne ne décide rien.** Elle remonte une quantité ou une fournée à
 * annuler ; le parent envoie, et la barre avance à la relecture.
 */
@Component({
  selector: 'app-worksheet-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SaleQuantityPipe,
    BatchChips,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldMeterComponent,
    OptionMention,
  ],
  templateUrl: './worksheet-line.html',
  styleUrl: './worksheet-line.scss',
  host: {
    '[class.is-done]': 'line().done',
    '[class.is-late]': 'late()',
    '[class.is-waiting]': 'waiting() !== null',
  },
})
export class WorksheetLine {
  readonly line = input.required<WorkshopLine>();

  /** Les raccourcis du produit (S2) : discrets ici, en touches dans le pavé. */
  readonly shortcuts = input<readonly WorkshopShortcutView[]>([]);

  /** Un geste de cette ligne est en vol : tout est désarmé le temps de l'envoi. */
  readonly busy = input(false);

  /** « Maintenant », en minutes depuis minuit — l'horloge de la fiche. */
  readonly now = input.required<number>();
  /** En mode vagues, le nom de chaque tranche : les paliers lisent « Matin », pas l'heure. */
  readonly trancheLabels = input<TrancheLabels>({});
  /**
   * Une fournée en route : « +30 · envoi… » pendant l'envoi, « +30 · en
   * attente » gardée sans réseau. Jamais ajoutée aux chiffres servis — la
   * barre n'avance que quand le serveur l'a dit.
   */
  readonly pending = input<LinePending | null>(null);
  /** « En attente de : Boulangerie » — les étapes qui n'ont pas coché ; `null` : aucune. */
  readonly stepsWaiting = input<string | null>(null);

  readonly recorded = output<number>();
  readonly cancelled = output<WorkshopBatch>();

  /** Le mot de la pastille de la fournée en route ; `null` sans fournée. */
  protected readonly pendingLabel = computed(() => {
    const pending = this.pending();
    if (pending === null) {
      return null;
    }
    const said = pending.state === 'sending' ? 'envoi…' : 'en attente';
    return `+${this.figure(pending.quantity)} · ${said}`;
  });

  private readonly keypad = inject(WorkshopKeypadOpener);

  private readonly steps = computed(() => steps(this.line()));
  private readonly current = computed(() => currentStep(this.line(), this.line().produced));

  protected readonly late = computed(
    () => !this.line().done && isLate(this.current(), this.line().produced, this.now()),
  );

  protected readonly lateLabel = computed(
    () => `En retard · ${String(lateMinutes(this.current(), this.now()))} min`,
  );

  /** Le chiffre en gros : le manque du palier en cours. */
  protected readonly stepLeft = computed(() => stepRemaining(this.line(), this.line().produced));

  /**
   * « palier 1 sur 2 · 120 », seulement quand la ligne porte plusieurs paliers.
   * Jamais « reste / palier » en gros : « 365 / 365 » sur une ligne pas
   * commencée se lisait comme une ligne finie (Hugo, 2026-11-01).
   */
  protected readonly stepOf = computed(() => {
    const current = this.current();
    const all = this.steps();
    if (current === null || all.length < 2) {
      return null;
    }
    // `current` vient d'un second calcul des paliers : on le retrouve par sa borne.
    const rank = all.findIndex((step) => step.to === current.to) + 1;
    return `palier ${String(rank)} sur ${String(all.length)} · ${this.figure(current.q)}`;
  });

  protected readonly stepBefore = computed(() =>
    beforeLabel(this.current()?.before ?? null, this.trancheLabels()),
  );

  protected readonly container = computed(() => {
    const container = this.line().container;
    return container === null
      ? 'pas de contenant réglé'
      : // « plaque de 1,5 kg » au poids : le contenant se règle en grammes (P6).
        `${container.singular} de ${this.figure(container.unitsPerContainer)}`;
  });

  protected readonly quickLabel = computed(() => {
    const container = this.line().container;
    return container === null ? null : `+ 1 ${container.singular}`;
  });

  /**
   * Les raccourcis montrés sur la ligne, sans celui qui vaut un contenant :
   * « + 1 plaque » le dit déjà (Hugo, 2026-10-28 — un doublon). Le pavé
   * dédoublonne de son côté.
   */
  /** Les pièces sorties au-delà du besoin. */
  protected readonly bonus = computed(() =>
    Math.max(0, this.line().produced - this.line().quantity),
  );

  protected readonly lineShortcuts = computed(() => {
    const units = this.line().container?.unitsPerContainer ?? null;
    return this.shortcuts().filter((shortcut) => shortcut.pieces !== units);
  });

  protected readonly waiting = computed(() => {
    const waiting = this.line().waitingOrders ?? null;
    if (waiting === null || this.line().done) {
      return null;
    }
    const plural = waiting.count > 1;
    const said = `${String(waiting.count)} commande${plural ? 's' : ''} attend${plural ? 'ent' : ''}`;
    return waiting.earliestHandover === null
      ? said
      : `${said} · remise ${clockLabel(waiting.earliestHandover)}`;
  });

  protected readonly quality = computed(() => {
    const status = this.line().quality ?? null;
    return status === null ? null : lineBadge(status);
  });

  protected readonly meterLabel = computed(() => `${this.line().productName} — pièces sorties`);

  /** La barre à paliers : un segment par palier, large de sa quantité (SPEC §3). */
  protected readonly segments = computed<readonly FoldMeterSegment[]>(() => {
    const produced = this.line().produced;
    const current = this.current();
    return this.steps().map((step) => {
      const met = produced >= step.to;
      const isCurrent = step === current;
      const tone = met ? 'success' : isCurrent ? (this.late() ? 'alert' : 'accent') : 'muted';
      return {
        value: Math.round(
          (SEGMENT_SCALE * Math.max(0, Math.min(step.q, produced - step.from))) / step.q,
        ),
        max: SEGMENT_SCALE,
        tone,
        current: isCurrent,
        label: `${met ? '✓ ' : ''}${this.figure(step.q)} ${beforeLabel(step.before, this.trancheLabels())}`,
      };
    });
  });

  /**
   * Les paliers, deux par rangée (Hugo, 2026-10-28 : un libellé ne doit jamais
   * être coupé), chacun la moitié de la barre.
   */
  protected readonly segmentRows = computed(() => rowsOf(this.segments()));

  /**
   * « 48 » ou « 1,25 kg » : une quantité de la ligne dans l'unité de
   * l'article (plan `pricing/vente-au-poids.md`, P6).
   */
  private figure(quantity: number): string {
    return saleQuantityLabel(quantity, this.line().saleUnit);
  }

  protected addContainer(): void {
    const container = this.line().container;
    if (container !== null) {
      this.recorded.emit(container.unitsPerContainer);
    }
  }

  /** Ouvre le pavé, prérempli du manque du palier (ou de `preset`, un raccourci). */
  protected async openKeypad(preset?: number): Promise<void> {
    const quantity = await this.keypad.openFor(
      this.line(),
      preset ?? this.stepLeft(),
      this.shortcuts(),
    );
    if (quantity !== null && !this.busy()) {
      this.recorded.emit(quantity);
    }
  }
}

/** Range les segments en rangées de deux. */
export function rowsOf(segments: readonly FoldMeterSegment[]): (readonly FoldMeterSegment[])[] {
  const rows: (readonly FoldMeterSegment[])[] = [];
  for (let at = 0; at < segments.length; at += STEPS_PER_ROW) {
    rows.push(segments.slice(at, at + STEPS_PER_ROW));
  }
  return rows;
}
