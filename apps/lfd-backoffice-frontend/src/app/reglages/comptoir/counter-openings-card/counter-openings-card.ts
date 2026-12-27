import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type {
  CounterOpeningSettingsPayload,
  CounterOpeningSettingsView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import {
  COUNTER_ACCOUNT_HELP,
  PROSPECT_HELP,
} from '../../../comptoir/nouvelle-commande-pro/account-kinds-help';
import { CounterOpeningsService } from '../counter-openings.service';

type LoadState = 'loading' | 'ready' | 'error';

const MODIFIED_AT = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});

/**
 * **Ce que le comptoir peut ouvrir** (`plan-comptes-du-comptoir.md`, § 3.8) :
 * « Compte au comptoir » et « Nouveau prospect », les deux boutons de
 * « Nouvelle commande pro ». Chaque bascule s'applique tout de suite, puis
 * relit. Sous `lfc_order_settings`, figé sans `:write`.
 */
@Component({
  selector: 'app-counter-openings-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInfoComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './counter-openings-card.html',
  styleUrl: './counter-openings-card.scss',
})
export class CounterOpeningsCard {
  private readonly service = inject(CounterOpeningsService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly counterAccountHelp = COUNTER_ACCOUNT_HELP;
  protected readonly prospectHelp = PROSPECT_HELP;
  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_settings:write'));
  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<CounterOpeningSettingsView | null>(null);
  protected readonly saving = signal(false);
  protected readonly failure = signal<string | null>(null);

  /** « Modifié par X, le … », ou le défaut d'un réglage jamais posé. */
  protected readonly lastChange = computed(() => {
    const view = this.view();
    if (view === null || view.updatedAt === null) {
      return 'Jamais réglé : les deux sont activés par défaut.';
    }
    const when = MODIFIED_AT.format(new Date(view.updatedAt));
    return view.updatedByName === null
      ? `Modifié le ${when}.`
      : `Modifié par ${view.updatedByName}, le ${when}.`;
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.view.set(await this.service.read());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Bascule un des deux, l'autre tel que servi, puis relit. */
  protected async change(patch: Partial<CounterOpeningSettingsPayload>): Promise<void> {
    const served = this.view();
    if (served === null || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.failure.set(null);
    try {
      await this.service.set({
        counterAccountsEnabled: served.counterAccountsEnabled,
        prospectsEnabled: served.prospectsEnabled,
        ...patch,
      });
      this.view.set(await this.service.read());
    } catch (error) {
      this.failure.set(httpErrorMessage(error, "Le réglage n'a pas pu être enregistré."));
      // Une vue neuve recrée les cases : elles reviennent à l'état servi.
      this.view.set({ ...served });
    } finally {
      this.saving.set(false);
    }
  }
}
