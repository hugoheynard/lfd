import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { StaffMeView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../../../api/api-config';
import { StaffToken } from '../../../../auth/staff-token';
import { AnotherPersonError } from './send-failure';

/**
 * **À qui est le jeton, au moment d'envoyer** (`plan-stock.md`, § 6). Les
 * onglets partagent la session Auth0 : quand Bob se connecte dans l'un, celui
 * resté ouvert au nom d'Ana part avec le jeton de Bob.
 *
 * Le jeton ne dit que son sujet. Un sujet jamais vu se demande à
 * `/admin/me`, une fois ; ensuite, aucun appel.
 */
@Injectable({ providedIn: 'root' })
export class SignedInPerson {
  private readonly http = inject(HttpClient);
  private readonly token = inject(StaffToken);
  private known: { readonly subject: string | null; readonly userId: string } | null = null;

  /** @throws {AnotherPersonError} le poste est passé à quelqu'un d'autre. */
  async assertStill(userId: string): Promise<void> {
    const subject = subjectOf(await this.token.bearer());
    if (this.known === null || this.known.subject !== subject) {
      const me = await firstValueFrom(this.http.get<StaffMeView>(`${B2B_API_BASE}/admin/me`));
      this.known = { subject, userId: me.id };
    }
    if (this.known.userId !== userId) {
      throw new AnotherPersonError();
    }
  }
}

/** Le `sub` d'un jeton ; le jeton entier s'il ne se lit pas, `null` sans jeton. */
function subjectOf(bearer: string | null): string | null {
  const payload = bearer?.split('.')[1];
  if (bearer === null || payload === undefined) {
    return bearer;
  }
  try {
    const claims: unknown = JSON.parse(atob(payload.replace(/-/gu, '+').replace(/_/gu, '/')));
    const subject: unknown =
      typeof claims === 'object' && claims !== null ? Reflect.get(claims, 'sub') : null;
    return typeof subject === 'string' ? subject : bearer;
  } catch {
    return bearer;
  }
}
