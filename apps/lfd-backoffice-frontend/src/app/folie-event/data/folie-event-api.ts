import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { FolieEventCreatedView, FolieEventRequestBody } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';
import { intentOptions } from '../../shared/gesture-intents';

const BASE = `${B2B_API_BASE}/folie-event/admin`;

type Params = Readonly<Record<string, string | undefined>>;

/**
 * Le transport des écrans de Folie Events : les routes `/folie-event/admin`.
 * Chaque service nomme ses gestes et ses types ; ici, il n'y a que le fil.
 */
@Injectable({ providedIn: 'root' })
export class FolieEventApi {
  private readonly http = inject(HttpClient);

  /** Un paramètre `undefined` ne part pas. */
  get<T>(path: readonly string[], params: Params = {}): Promise<T> {
    const sent = Object.entries(params).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, value] as const],
    );
    return firstValueFrom(this.http.get<T>(urlOf(path), { params: Object.fromEntries(sent) }));
  }

  /** Un fichier. Un refus arrive lui aussi en `Blob` : le lire avec `blobRefusalMessage`. */
  file(path: readonly string[], params: Readonly<Record<string, string>> = {}): Promise<Blob> {
    return firstValueFrom(this.http.get(urlOf(path), { params, responseType: 'blob' }));
  }

  /** Une création, sous la clé d'intention du geste. */
  create(
    path: readonly string[],
    body: FolieEventRequestBody,
    intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return firstValueFrom(
      this.http.post<FolieEventCreatedView>(urlOf(path), body, intentOptions(intentKey)),
    );
  }

  /** Un geste qui rend autre chose qu'un identifiant, sous sa clé d'intention. */
  send<T>(path: readonly string[], body: FolieEventRequestBody, intentKey: string): Promise<T> {
    return firstValueFrom(this.http.post<T>(urlOf(path), body, intentOptions(intentKey)));
  }

  post<T = void>(path: readonly string[], body: FolieEventRequestBody): Promise<T> {
    return firstValueFrom(this.http.post<T>(urlOf(path), body));
  }

  async put(path: readonly string[], body: FolieEventRequestBody = {}): Promise<void> {
    await firstValueFrom(this.http.put<void>(urlOf(path), body));
  }

  async delete(path: readonly string[]): Promise<void> {
    await firstValueFrom(this.http.delete<void>(urlOf(path)));
  }
}

function urlOf(path: readonly string[]): string {
  return [BASE, ...path.map(encodeURIComponent)].join('/');
}
