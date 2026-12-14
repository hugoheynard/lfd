import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { FolieShopVocabulariesView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE } from './folie-shop-api';

/**
 * **Les vocabulaires de la Folie Shop** — `GET /folie-shop/admin/vocabularies`
 * (`plan-catalogue.md`, § 8.0) : grilles, couleurs et arbre des catégories en
 * service, listes fermées de la fiche textile, en une lecture. Un écran du
 * catalogue s'ouvre sur deux appels, sa page et celui-ci.
 */
@Injectable({ providedIn: 'root' })
export class VocabulariesService {
  private readonly http = inject(HttpClient);

  async read(): Promise<FolieShopVocabulariesView> {
    return firstValueFrom(
      this.http.get<FolieShopVocabulariesView>(`${FOLIE_SHOP_ADMIN_BASE}/vocabularies`),
    );
  }
}
