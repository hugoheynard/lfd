import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { FolieEventLegalTextView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  type FoldBadgeVariant,
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { startLabel } from '../data/labels';
import { LEGAL_LABELS, LegalService } from '../data/legal.service';

type LoadState = 'loading' | 'error' | 'ready';

/** **Les textes légaux** : les CGV de chaque société, et ceux communs au site des billets. */
@Component({
  selector: 'app-fe-legal-texts-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './legal-texts-page.html',
})
export class LegalTextsPage {
  private readonly api = inject(LegalService);
  private readonly router = inject(Router);

  protected readonly state = signal<LoadState>('loading');
  protected readonly rows = signal<readonly FolieEventLegalTextView[]>([]);
  protected readonly rowKey = ({ kind, company }: FolieEventLegalTextView): string =>
    company?.id ?? kind;

  protected readonly columns: readonly FoldTableColumn<FolieEventLegalTextView>[] = [
    { key: 'text', label: 'Texte', value: ({ kind }) => LEGAL_LABELS[kind] },
    { key: 'for', label: 'Pour', value: ({ company }) => company?.name ?? 'Tout le site' },
    { key: 'state', label: 'État' },
    {
      key: 'online',
      label: 'En ligne depuis',
      value: ({ published }) =>
        published === null
          ? '—'
          : `${startLabel(published.publishedAt)}, version ${published.number}`,
    },
  ];

  constructor() {
    void this.reload();
  }

  protected stateOf(row: FolieEventLegalTextView): { label: string; variant: FoldBadgeVariant } {
    if (row.published === null) {
      return row.draft === null
        ? { label: 'À écrire', variant: 'warning' }
        : { label: 'Brouillon à publier', variant: 'warning' };
    }
    return row.unpublishedChanges
      ? { label: 'Modifié, à publier', variant: 'warning' }
      : { label: 'En ligne', variant: 'success' };
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    try {
      this.rows.set((await this.api.list()).texts);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  open({ kind, company }: FolieEventLegalTextView): void {
    void this.router.navigate(
      company === null ? ['/folie-event/legal/site', kind] : ['/folie-event/legal/cgv', company.id],
    );
  }
}
