import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { FolieEventLedgerEntityView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { JournalStore } from '../data/journal.store';
import { JournalCompany } from '../journal-company/journal-company';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Le journal des ventes de la billetterie**, une société à la fois ; celle
 * qu'on regarde est dans l'adresse (`?societe=`), la première sinon.
 */
@Component({
  selector: 'app-fe-journal-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    JournalCompany,
  ],
  providers: [JournalStore],
  templateUrl: './journal-page.html',
  styleUrl: './journal-page.scss',
})
export class JournalPage {
  private readonly store = inject(JournalStore);
  private readonly router = inject(Router);

  /** Le paramètre `?societe=` de l'adresse. */
  readonly societe = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly loadError = signal('');
  protected readonly generating = this.store.generating.asReadonly();
  protected readonly options = computed(() =>
    this.store.entities().map(({ legalEntityId, name }) => ({ value: legalEntityId, label: name })),
  );
  /** Zéro ou une société : `@for` refait sa fiche quand on en change, saisies et refus compris. */
  protected readonly shown = computed((): readonly FolieEventLedgerEntityView[] => {
    const entities = this.store.entities();
    const asked = entities.find(({ legalEntityId }) => legalEntityId === this.societe());
    return asked === undefined ? entities.slice(0, 1) : [asked];
  });

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    try {
      await this.store.reload();
      this.state.set('ready');
    } catch (error) {
      this.loadError.set(httpErrorMessage(error, 'Le serveur n’a pas répondu.'));
      this.state.set('error');
    }
  }

  async choose(societe: string): Promise<void> {
    await this.router.navigate([], {
      queryParams: { societe },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
