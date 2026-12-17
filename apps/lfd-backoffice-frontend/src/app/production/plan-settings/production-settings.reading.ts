import { computed, inject, type Signal, signal } from '@angular/core';
import type { ProductionSettingsView } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../auth/permissions.store';
import { ProductionSettingsService } from '../production-settings.service';

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly view: ProductionSettingsView };

/** Les réglages du fournil, tels qu'une page les lit. */
export interface ProductionSettingsReading {
  readonly state: Signal<LoadState>;
  /** `null` tant que rien n'est lu. */
  readonly view: Signal<ProductionSettingsView | null>;
  /**
   * Sans `production_settings:write`, tout est en lecture seule : le serveur
   * refuserait de toute façon, et un champ qui promet une écriture refusée
   * ressemble à une panne.
   */
  readonly canWrite: Signal<boolean>;
  /** Relit, sans repasser par le chargement une fois la page affichée. */
  readonly reload: () => Promise<void>;
}

/**
 * **La lecture des réglages du fournil**, partagée par la page Fournil et les
 * onglets du Plan de production : une seule route les sert. À appeler dans un
 * contexte d'injection ; la première lecture part aussitôt.
 */
export function readProductionSettings(): ProductionSettingsReading {
  const api = inject(ProductionSettingsService);
  const permissions = inject(PermissionsStore);
  const state = signal<LoadState>({ status: 'loading' });

  const reload = async (): Promise<void> => {
    if (state().status !== 'ready') {
      state.set({ status: 'loading' });
    }
    try {
      state.set({ status: 'ready', view: await api.settings() });
    } catch {
      state.set({ status: 'error' });
    }
  };
  void reload();

  return {
    state: state.asReadonly(),
    view: computed(() => {
      const current = state();
      return current.status === 'ready' ? current.view : null;
    }),
    canWrite: computed(() => permissions.can('production_settings:write')),
    reload,
  };
}
