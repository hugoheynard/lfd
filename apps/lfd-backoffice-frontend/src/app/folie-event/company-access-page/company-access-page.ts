import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type {
  FolieEventCompanyAccessView,
  FolieEventCompanyManagerView,
  FolieEventCompanyView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { ProgrammeService } from '../data/programme.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Qui gère quelle société** (`plan-e1.md`, § 6). Une personne ne voit que les
 * soirées des sociétés cochées ici ; sans aucune, elle ne voit rien. Chaque
 * case s'enregistre aussitôt, et s'inscrit au journal.
 */
@Component({
  selector: 'app-fe-company-access-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './company-access-page.html',
  styleUrl: './company-access-page.scss',
})
export class CompanyAccessPage {
  private readonly api = inject(ProgrammeService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly state = signal<LoadState>('loading');
  protected readonly access = signal<FolieEventCompanyAccessView>({ companies: [], managers: [] });
  protected readonly busy = signal(false);
  protected readonly canWrite = computed(() => this.permissions.can('folie_event_settings:write'));

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    try {
      this.access.set(await this.api.companyAccess());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Une société archivée ne s'ouvre plus, mais se retire encore à qui la gère. */
  protected companiesFor({
    companyIds,
  }: FolieEventCompanyManagerView): readonly FolieEventCompanyView[] {
    return this.access().companies.filter(
      ({ id, archived }) => !archived || companyIds.includes(id),
    );
  }

  async toggle(
    { staffUserId }: FolieEventCompanyManagerView,
    { id }: FolieEventCompanyView,
    managed: boolean,
  ): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await (managed
        ? this.api.grantCompany(staffUserId, id)
        : this.api.revokeCompany(staffUserId, id));
    } catch (error) {
      this.notify.refused(error, 'L’accès n’a pas pu être changé.');
    }
    try {
      // Relu même après un refus : la case revient à ce que le serveur tient.
      this.access.set(await this.api.companyAccess());
    } catch (error) {
      this.notify.error(error, 'La liste n’a pas pu être relue : rechargez la page.');
    } finally {
      this.busy.set(false);
    }
  }
}
