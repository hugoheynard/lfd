import { inject, Injectable } from '@angular/core';
import type {
  FolieEventCompanyTotalView,
  FolieEventDashboardView,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

/** **La première page** (`tableau-de-bord.md`) : la semaine, et les totaux lus une seule fois. */
@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly api = inject(FolieEventApi);

  /** @param day un jour de la semaine voulue ; `undefined` : celle d'aujourd'hui. */
  week(day: string | undefined): Promise<FolieEventDashboardView> {
    return this.api.get(['dashboard'], { day });
  }

  totals(): Promise<readonly FolieEventCompanyTotalView[]> {
    return this.api.get(['dashboard', 'totals']);
  }
}
