import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import type { FolieEventCompanyView, FolieEventVenueView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import type { HasPendingChanges } from '../../pim/catalogue/product-form/pending-changes.guard';
import { ProgrammeService } from '../data/programme.service';
import { VenueCard } from '../venue-card/venue-card';
import { VenueDanger } from '../venue-danger/venue-danger';
import { VenueSpaces } from '../venue-spaces/venue-spaces';

type LoadState = 'loading' | 'error' | 'ready';

type VenueTab = 'informations' | 'espaces' | 'danger';

/**
 * **Un lieu** : sa fiche et ses espaces. Sans identifiant, un lieu neuf : ses espaces se
 * dessinent une fois qu'il existe. L'onglet est dans l'adresse, et en changer ne perd pas
 * une saisie en cours.
 */
@Component({
  selector: 'app-fe-venue-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Pas de `RouterLink` : il se poserait AUSSI sur `fold-back-link`, qui a déjà le
  // sien, et la seconde sortie passerait la garde.
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabsComponent,
    VenueCard,
    VenueDanger,
    VenueSpaces,
  ],
  templateUrl: './venue-page.html',
  styleUrl: './venue-page.scss',
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class VenuePage implements HasPendingChanges {
  private readonly api = inject(ProgrammeService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Le segment `:id` de la route ; absent : un lieu neuf. */
  readonly id = input<string>();
  /** `?onglet=espaces` ; absent, ou fermé à la personne : la fiche. */
  readonly onglet = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly venue = signal<FolieEventVenueView | null>(null);
  protected readonly companies = signal<readonly FolieEventCompanyView[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
  protected readonly canReadSpaces = computed(() => this.permissions.can('seating_plans:read'));

  protected readonly tabs = computed<readonly { readonly key: VenueTab; readonly label: string }[]>(
    () => {
      const venue = this.venue();
      return [
        { key: 'informations', label: 'Informations' },
        ...(venue !== null && this.canReadSpaces()
          ? [{ key: 'espaces' as const, label: 'Espaces' }]
          : []),
        ...(venue?.status === 'active' && this.canWrite()
          ? [{ key: 'danger' as const, label: 'Danger' }]
          : []),
      ];
    },
  );
  protected readonly tab = computed<VenueTab>(
    () => this.tabs().find(({ key }) => key === this.onglet())?.key ?? 'informations',
  );

  private readonly card = viewChild(VenueCard);
  /** Le lieu vient d'être créé : on part vers son adresse, rien ne se perd. */
  private readonly created = signal(false);
  private readonly unsaved = computed(() => !this.created() && (this.card()?.dirty() ?? false));
  /** Une sortie a été retenue : la suivante passe, sauf si la saisie a changé depuis. */
  private readonly warned = linkedSignal({
    source: () => this.card()?.draft(),
    computation: () => false,
  });
  protected readonly leaveWarned = computed(() => this.warned() && this.unsaved());
  private readonly leaving = viewChild('leaving', { read: ElementRef<HTMLElement> });

  constructor() {
    effect(() => this.leaving()?.nativeElement.scrollIntoView?.({ block: 'nearest' }));
    effect(() => {
      this.id();
      untracked(() => void this.load());
    });
  }

  async showTab(tab: VenueTab): Promise<void> {
    await this.router.navigate([], {
      queryParams: { onglet: tab === 'informations' ? null : tab },
      replaceUrl: true,
    });
  }

  /** Sa fiche dit qu'il est archivé, et permet de le remettre en service. */
  async archived(): Promise<void> {
    await this.load();
    await this.showTab('informations');
  }

  /** La première sortie est retenue et dite ; la seconde passe. */
  canLeave(): boolean {
    if (!this.unsaved() || this.warned()) {
      return true;
    }
    this.warned.set(true);
    return false;
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.unsaved()) {
      event.preventDefault();
    }
  }

  async load(): Promise<void> {
    const id = this.id();
    // Relire après un enregistrement ne vide pas la page.
    if (this.venue()?.id !== id) {
      this.state.set('loading');
    }
    try {
      const [companies, venue] = await Promise.all([
        this.api.companies(),
        id === undefined ? null : this.api.venue(id),
      ]);
      if (id === this.id()) {
        this.companies.set(companies);
        this.venue.set(venue);
        this.created.set(false);
        this.state.set('ready');
      }
    } catch {
      this.state.set('error');
    }
  }

  async saved(id: string): Promise<void> {
    if (this.id() !== undefined) {
      await this.load();
      return;
    }
    this.created.set(true);
    await this.router.navigate(['/folie-event/lieux', id], { replaceUrl: true });
  }
}
