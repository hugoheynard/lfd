import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CounterOpeningSettingsPayload,
  CounterOpeningSettingsView,
  CounterOpeningsView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

/**
 * **Ce que le comptoir peut ouvrir** (`plan-comptes-du-comptoir.md`, § 3.8).
 * Deux lectures, deux droits : le réglage et son auteur sous
 * `lfc_order_settings`, les deux interrupteurs seuls sous `b2b_counter`.
 */
@Injectable({ providedIn: 'root' })
export class CounterOpeningsService {
  private readonly http = inject(HttpClient);
  private readonly settingsUrl = `${B2B_API_BASE}/admin/counter-opening-settings`;

  /** Pour l'agent du comptoir : ce qu'il peut ouvrir. */
  current(): Promise<CounterOpeningsView> {
    return firstValueFrom(
      this.http.get<CounterOpeningsView>(`${B2B_API_BASE}/admin/counter/openings`),
    );
  }

  /** Pour l'écran des réglages : le réglage, son auteur, son instant. */
  read(): Promise<CounterOpeningSettingsView> {
    return firstValueFrom(this.http.get<CounterOpeningSettingsView>(this.settingsUrl));
  }

  /** `204` sans corps : l'appelant relit. */
  set(payload: CounterOpeningSettingsPayload): Promise<void> {
    return firstValueFrom(this.http.put<void>(this.settingsUrl, payload));
  }
}
