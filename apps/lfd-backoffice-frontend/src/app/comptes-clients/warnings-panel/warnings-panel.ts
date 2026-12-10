import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FoldButtonComponent,
  FoldIconComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelContent,
  type FoldPanelDefaults,
} from 'fold-ng';

import type { AdminCompany } from '../admin-company';
import { warningCards, type WarningCard } from '../warnings-gallery/warnings-gallery.model';

/** Ce que la liste des comptes passe au panneau. */
export interface WarningsPanelData {
  readonly companies: readonly AdminCompany[];
  /** L'instant qui date les cartes — celui du chargement de la liste. */
  readonly now: Date;
}

/**
 * **« À traiter »** — ce qui, dans le portefeuille, appelle un geste, en
 * panneau à droite plutôt qu'en rangée au-dessus de la table (décidé par Hugo
 * le 2026-12-10) : la table garde la hauteur, et le bouton de l'en-tête dit
 * le compte.
 *
 * Une carte ouvre la fiche du compte et ferme le panneau : on y va pour
 * traiter, pas pour revenir à la liste par-dessus.
 */
@Component({
  selector: 'app-warnings-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldButtonComponent,
    FoldIconComponent,
    FoldPanelHeaderComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
  ],
  templateUrl: './warnings-panel.html',
  styleUrl: './warnings-panel.scss',
})
export class WarningsPanel implements FoldPanelContent<WarningsPanelData> {
  static readonly foldPanel: FoldPanelDefaults = { side: 'right', width: 'md' };

  readonly data = input<WarningsPanelData | undefined>();

  private readonly panel = inject<FoldPanelRef<void>>(FoldPanelRef);

  protected readonly cards = computed<readonly WarningCard[]>(() => {
    const data = this.data();
    return data === undefined ? [] : warningCards(data.companies, data.now);
  });

  protected readonly subtitle = computed(() => {
    const count = this.cards().length;
    return `${count} compte${count > 1 ? 's' : ''} appelle${count > 1 ? 'nt' : ''} un geste`;
  });

  protected close(): void {
    this.panel.close();
  }
}
