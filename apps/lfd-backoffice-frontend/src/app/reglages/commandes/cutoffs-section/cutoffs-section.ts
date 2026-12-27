import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import type { OrderCutoffView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { OrderCutoffsService } from '../order-cutoffs.service';
import { SettingRow } from '../setting-row/setting-row';
import { CutoffDialog, type CutoffDialogData } from './cutoff-dialog/cutoff-dialog';
import { cutoffSentence, graceSentence } from './cutoff-format';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * **L'heure limite générale** — Réglages › Commandes › Heure limite de
 * commande. Une seule règle, pour tout le monde (décidé par Hugo le
 * 2026-10-21) ; elle ne se supprime pas.
 *
 * Le rattrapage, colonne de la même règle, se règle dans son onglet
 * (`GraceCard`) : ici, il se lit seulement.
 *
 * Le serveur ouvre la lecture sous `lfc_order_settings:read` et l'écriture
 * sous `lfc_order_settings:write` : sans ce dernier, la règle se lit et aucun
 * geste ne promet un refus.
 */
@Component({
  selector: 'app-cutoffs-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    SettingRow,
  ],
  templateUrl: './cutoffs-section.html',
  styleUrl: './cutoffs-section.scss',
})
export class CutoffsSection {
  private readonly api = inject(OrderCutoffsService);
  private readonly panelHost = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_settings:write'));

  protected readonly state = signal<LoadState>('loading');
  protected readonly general = signal<OrderCutoffView | null>(null);

  /** La règle lue, à chaque chargement : la page en déduit l'arrêt du plan et l'avertissement des dérogations. */
  readonly ruleLoaded = output<OrderCutoffView | null>();

  constructor() {
    void this.load();
  }

  /** Publique : la page relit la règle quand le rattrapage, réglé à côté, a changé. */
  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const rule = await this.api.general();
      this.general.set(rule);
      this.state.set('ready');
      this.ruleLoaded.emit(rule);
    } catch {
      this.state.set('error');
    }
  }

  protected editTime(): void {
    const data: CutoffDialogData = { rule: this.general() };
    void this.panelHost.open(CutoffDialog, { data }).closed.then((saved) => {
      if (saved === true) {
        void this.load();
      }
    });
  }

  /** « + 45 min de rattrapage », ou rien : il se règle dans l'onglet voisin. */
  protected grace(rule: OrderCutoffView): string | null {
    return graceSentence(rule);
  }

  protected sentence(rule: OrderCutoffView): string {
    return cutoffSentence(rule);
  }
}
