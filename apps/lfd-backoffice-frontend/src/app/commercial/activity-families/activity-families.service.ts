import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  ActivityFamiliesView,
  ReplaceActivityFamiliesPayload,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../../api/api-config';

/**
 * Transport des **familles d'activité** (Réglages ▸ Commercial). L'écriture
 * remplace la liste entière — l'invariant (un code dans une seule famille)
 * porte sur l'ensemble — et rend la liste relue.
 */
@Injectable({ providedIn: 'root' })
export class ActivityFamiliesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${B2B_API_BASE}/admin/activity-families`;

  list(): Promise<ActivityFamiliesView> {
    return firstValueFrom(this.http.get<ActivityFamiliesView>(this.url));
  }

  replace(payload: ReplaceActivityFamiliesPayload): Promise<ActivityFamiliesView> {
    return firstValueFrom(this.http.put<ActivityFamiliesView>(this.url, payload));
  }
}
