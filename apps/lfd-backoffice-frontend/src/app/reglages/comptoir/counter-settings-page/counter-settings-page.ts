import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  CounterSettingsPayload,
  CounterSettingsView,
  CounterSiteSettingsView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CounterAccountCeilingCard } from '../counter-account-ceiling-card/counter-account-ceiling-card';
import { CounterOpeningsCard } from '../counter-openings-card/counter-openings-card';
import { CounterSettingsService } from '../counter-settings.service';

type LoadState = 'loading' | 'ready' | 'error';

const MODIFIED_AT = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});

/**
 * **Réglages › Comptoir** — point par point, désactivé par défaut : suivre
 * l'état du stock (Hugo, 2026-11-19). Une case par point ; chaque bascule
 * s'applique tout de suite, puis relit.
 *
 * Laisser le « Retrait immédiat » passer sans le stock reçu (⑧) se règle dans
 * « Qui commande », son seul endroit
 * (`documentation/commandes/passation/qui-commande.md`,
 * § 3.4) : la page en dit l'état par point et y renvoie. La route posant les
 * deux réglages ensemble, la bascule du suivi renvoie ⑧ tel qu'il est lu.
 *
 * Sous `lfc_order_settings`, comme les routes `admin/counter-settings` : la
 * page se fige sans `:write`.
 */
@Component({
  selector: 'app-counter-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CounterAccountCeilingCard,
    CounterOpeningsCard,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './counter-settings-page.html',
  styleUrl: './counter-settings-page.scss',
})
export class CounterSettingsPage {
  private readonly service = inject(CounterSettingsService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_settings:write'));

  protected readonly state = signal<LoadState>('loading');
  protected readonly settings = signal<CounterSettingsView | null>(null);
  protected readonly sites = computed(() => this.settings()?.sites ?? []);
  /** Le point dont la bascule est en cours ; `null` sinon. */
  protected readonly saving = signal<string | null>(null);
  /** Le dernier refus, en clair ; `null` quand le dernier envoi a abouti. */
  protected readonly failure = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.settings.set(await this.service.read());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** « Modifié par X, le … », ou le défaut d'un point jamais réglé. */
  protected lastChange(site: CounterSiteSettingsView): string {
    if (site.updatedAt === null) {
      return 'Jamais réglé : désactivé par défaut.';
    }
    const when = MODIFIED_AT.format(new Date(site.updatedAt));
    return site.updatedBy === null
      ? `Modifié le ${when}.`
      : `Modifié par ${site.updatedBy}, le ${when}.`;
  }

  /** Bascule le suivi d'un point, puis relit. */
  protected setStockTracking(site: CounterSiteSettingsView, stockTracking: boolean): Promise<void> {
    return this.save(
      site,
      { stockTracking, immediateWithoutStock: site.immediateWithoutStock },
      `Le suivi du stock de « ${site.siteLabel} » n'a pas pu être enregistré.`,
    );
  }

  /** L'état de ⑧ pour un point, en mots. */
  protected immediateLine(site: CounterSiteSettingsView): string {
    return site.immediateWithoutStock
      ? 'Vend aussi sans le stock reçu.'
      : 'Vend sur le stock reçu seulement.';
  }

  /** Pose les deux réglages, puis relit. Un refus laisse l'état servi, avec la raison. */
  private async save(
    site: CounterSiteSettingsView,
    payload: CounterSettingsPayload,
    fallback: string,
  ): Promise<void> {
    if (this.saving() !== null) {
      return;
    }
    this.saving.set(site.siteId);
    this.failure.set(null);
    try {
      await this.service.setSettings(site.siteId, payload);
      this.settings.set(await this.service.read());
    } catch (error) {
      this.failure.set(httpErrorMessage(error, fallback));
      // La case revient à l'état servi : des lignes neuves recréent les cases.
      this.settings.update((view) =>
        view === null ? null : { sites: view.sites.map((line) => ({ ...line })) },
      );
    } finally {
      this.saving.set(null);
    }
  }
}
