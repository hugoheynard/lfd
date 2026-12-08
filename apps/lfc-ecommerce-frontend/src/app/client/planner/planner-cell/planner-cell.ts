import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PlannedLineCheckView } from '@lfd/shop-contracts';
import {
  FoldBadgeComponent,
  type FoldBadgeVariant,
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldElementTitleComponent,
  FoldPopoverTriggerDirective,
} from 'fold-ng';

import { ClientLocale } from '../../client-locale.service';
import { plannerCopy } from '../../copy/screens/planner.copy';
import { screenCopy } from '../../copy/shop-copy-composer';
import { formatCents } from '../../format-money';
import { nextQuantity, previousQuantity, quantityLabel } from '../../shop/sale-unit';
import { ShopCatalogue } from '../../shop/shop-catalogue.store';
import type { CellTotal } from '../planner-cards';
import { PlannerHelpMark } from '../planner-help-mark/planner-help-mark';
import { isReady, lineCheckOf, type PlannerCell, type PlannerDirectStatus } from '../planner-grid';

/** Une case vers laquelle une ligne peut aller, et pourquoi elle ne le peut pas. */
const STATE_VARIANTS: Readonly<Record<PlannerCell['status'], FoldBadgeVariant>> = {
  draft: 'neutral',
  placed: 'success',
  refused: 'alert',
  missed: 'warning',
};

/** Une commande directe : servie en succès, non retirée en avertissement, en cours en information. */
const DIRECT_VARIANTS: Readonly<Record<PlannerDirectStatus, FoldBadgeVariant>> = {
  placed: 'info',
  confirmed: 'info',
  in_production: 'info',
  ready: 'info',
  partially_handed_over: 'info',
  fulfilled: 'success',
  no_show: 'warning',
};

export interface PlannerTarget {
  readonly key: string;
  readonly label: string;
  /** La phrase du refus quand l'article ne passe pas ce jour-là, sinon `null`. */
  readonly refusal: string | null;
}

/** Une ligne de case, prête à dessiner. */
interface LineRow {
  readonly sku: string;
  readonly name: string;
  readonly quantity: number;
  readonly quantityText: string;
  readonly blocking: string | null;
  readonly targets: readonly PlannerTarget[];
}

/**
 * **Une case du planificateur** — un jour × un créneau, un panier (plan
 * `planificateur/plan-planificateur-de-commandes.md`, § 3.2, § 4 bis, § 6.1).
 *
 * En tête : le total HT du devis, indicatif. Ses lignes, avec − et ＋, et
 * « Déplacer vers… / Retirer » au menu ; une ligne qui bloquerait la
 * commande est en avertissement, avec la phrase du refus réel (annoncée au
 * lecteur d'écran quand elle paraît). En pied : quand elle se commande, ou ce
 * qu'elle est devenue.
 *
 * Pendant un glisser, une case où l'article ne passe pas est grisée et dit
 * pourquoi ; elle refuse le dépôt.
 */
@Component({
  selector: 'app-planner-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PlannerHelpMark,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldElementTitleComponent,
    FoldPopoverTriggerDirective,
    RouterLink,
  ],
  templateUrl: './planner-cell.html',
  styleUrl: './planner-cell.scss',
})
export class PlannerCellComponent {
  readonly cell = input.required<PlannerCell>();
  readonly label = input.required<string>();
  /** L'en-tête de la commande : « Retrait · Le Labo · 7 h – 9 h », ou l'invite à choisir. */
  readonly heading = input.required<string>();
  readonly checks = input.required<readonly PlannedLineCheckView[]>();
  readonly total = input<CellTotal | undefined>(undefined);
  readonly editable = input.required<boolean>();
  /** Les autres cases, pour « Déplacer vers… », chacune avec son refus pour un SKU. */
  readonly targetsFor = input.required<(sku: string) => readonly PlannerTarget[]>();
  /** Pendant un glisser : la phrase du refus de cette case, `''` si elle accepte, `null` hors glisser. */
  readonly dropState = input<string | null>(null);
  /** Une commande est copiée, et celle-ci peut la recevoir. */
  readonly canPaste = input(false);
  /** La commande est garnie : elle porte une case pour la sélection. */
  readonly selectable = input(false);
  readonly selected = input(false);
  /** Les étapes du mode d'aide que cette commande porte (vide : aide masquée). */
  readonly helpSteps = input<readonly number[]>([]);

  readonly quantityChange = output<{ readonly sku: string; readonly quantity: number }>();
  readonly moveLine = output<{ readonly sku: string; readonly to: string }>();
  readonly lineDragStart = output<string>();
  readonly lineDragEnd = output<void>();
  readonly dropped = output<void>();
  /** « Changer » / « Choisir » : le mode et l'heure de CETTE commande. */
  readonly change = output<void>();
  readonly copyOrder = output<void>();
  readonly pasteOrder = output<void>();
  readonly selectedChange = output<boolean>();

  protected readonly copy = screenCopy('planner', plannerCopy);
  private readonly catalogue = inject(ShopCatalogue);
  private readonly locale = inject(ClientLocale);

  protected readonly rows = computed<readonly LineRow[]>(() => {
    const cell = this.cell();
    const checks = this.checks();
    const targetsFor = this.targetsFor();
    return cell.lines.map((line) => {
      const item = this.catalogue.itemOf(line.sku);
      return {
        sku: line.sku,
        name: item?.name ?? line.sku,
        quantity: line.quantity,
        quantityText: `×${quantityLabel(line.quantity, item?.saleUnit)}`,
        blocking: lineCheckOf(checks, cell.columnId, line.sku)?.blocking?.reason ?? null,
        targets: targetsFor(line.sku),
      };
    });
  });

  protected readonly blockingCount = computed(
    () => this.rows().filter((row) => row.blocking !== null).length,
  );

  protected readonly blockingText = computed(() => {
    const count = this.blockingCount();
    const copy = this.copy();
    return count === 1 ? copy.blockingOne : copy.blockingMany.replace('{n}', String(count));
  });

  protected readonly totalText = computed(() => {
    const total = this.total();
    const copy = this.copy();
    if (total === 'pending' || total === undefined) {
      return this.cell().lines.length === 0
        ? copy.totalHt.replace('{amount}', formatCents(0))
        : copy.totalPending;
    }
    if (total === 'failed') {
      return copy.totalFailed;
    }
    return copy.totalHt.replace('{amount}', formatCents(total));
  });

  /** « se commande mar. 2 déc. à 14:00 », en heure de Paris. */
  protected readonly convertsText = computed(() => {
    const when = this.when();
    const copy = this.copy();
    return when === null ? copy.convertsUnknown : copy.convertsAt.replace('{when}', when);
  });

  /** Sans mode ni heure : les choisir avant le gel, sinon la commande ne passe pas. */
  protected readonly chooseBeforeText = computed(() => {
    const when = this.when();
    const copy = this.copy();
    return when === null ? copy.chooseBeforeUnknown : copy.chooseBefore.replace('{when}', when);
  });

  /** L'instant de gel, « mar. 2 déc. à 14:00 » en heure de Paris, ou `null`. */
  private readonly when = computed(() => {
    const at = this.cell().convertsAt;
    if (at === null) {
      return null;
    }
    return new Intl.DateTimeFormat(this.locale.current(), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Paris',
    }).format(new Date(at));
  });

  protected readonly ready = computed(() => isReady(this.cell()));

  protected readonly subtitle = computed(() => `${this.totalText()} · ${this.copy().indicative}`);

  /** Le ton du badge d'état : commandée en succès, non passée en alerte, manquée en avertissement. */
  protected readonly stateVariant = computed<FoldBadgeVariant>(() => {
    const direct = this.cell().directStatus;
    return direct === undefined ? STATE_VARIANTS[this.cell().status] : DIRECT_VARIANTS[direct];
  });

  protected helps(step: number): boolean {
    return this.helpSteps().includes(step);
  }

  protected helpName(step: number): string {
    const copy = this.copy();
    return copy.helpMarkName
      .replace('{n}', String(step))
      .replace('{title}', copy.helpSteps[step - 1]?.title ?? '');
  }

  protected helpText(step: number): string {
    return this.copy().helpSteps[step - 1]?.text ?? '';
  }

  protected readonly stateText = computed(() => {
    const cell = this.cell();
    const copy = this.copy();
    if (cell.directStatus !== undefined) {
      const direct = cell.directStatus;
      const delivered =
        cell.routing?.method === 'delivery' &&
        (direct === 'fulfilled' || direct === 'partially_handed_over');
      return delivered ? copy.directDelivered[direct] : copy.directStates[direct];
    }
    return cell.status === 'draft' ? null : copy.states[cell.status];
  });

  protected increase(sku: string, quantity: number): void {
    const item = this.catalogue.itemOf(sku);
    this.quantityChange.emit({
      sku,
      quantity: item === null ? quantity + 1 : nextQuantity(item, quantity),
    });
  }

  protected decrease(sku: string, quantity: number): void {
    const item = this.catalogue.itemOf(sku);
    this.quantityChange.emit({
      sku,
      quantity: item === null ? quantity - 1 : previousQuantity(item, quantity),
    });
  }

  protected remove(sku: string): void {
    this.quantityChange.emit({ sku, quantity: 0 });
  }

  protected named(template: string, name: string): string {
    return template.replace('{name}', name);
  }

  protected onDragStart(event: DragEvent, sku: string): void {
    event.dataTransfer?.setData('text/plain', sku);
    if (event.dataTransfer !== null) {
      event.dataTransfer.effectAllowed = 'move';
    }
    this.lineDragStart.emit(sku);
  }

  /** Un dépôt n'est permis que là où l'article passe : ailleurs, le navigateur le refuse. */
  protected onDragOver(event: DragEvent): void {
    if (this.dropState() === '' && this.editable()) {
      event.preventDefault();
    }
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    if (this.dropState() === '' && this.editable()) {
      this.dropped.emit();
    }
  }
}
