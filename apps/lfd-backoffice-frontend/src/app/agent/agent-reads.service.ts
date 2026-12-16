import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { AgentReadAnswer, AgentReadsView, AgentReadView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';

/** Les lectures de l'agent : l'annuaire que l'API sert, et un `GET` sur l'une d'elles. */
@Injectable({ providedIn: 'root' })
export class AgentReadsService {
  private readonly http = inject(HttpClient);

  /** Les lectures permises au compte, décrites par l'API en service. */
  async directory(): Promise<readonly AgentReadView[]> {
    const view = await firstValueFrom(
      this.http.get<AgentReadsView>(`${B2B_API_BASE}/admin/agent-reads`),
    );
    return view.reads;
  }

  /**
   * 🔴 Un `GET`, et rien d'autre : aucune méthode ne se passe en paramètre.
   */
  read(url: string, filters: Readonly<Record<string, string>>): Promise<AgentReadAnswer> {
    return firstValueFrom(
      this.http.get<AgentReadAnswer>(`${B2B_API_BASE}${url}`, { params: { ...filters } }),
    );
  }
}
