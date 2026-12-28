import { inject, Injectable } from '@angular/core';
import type {
  FolieEventLegalKind,
  FolieEventLegalTextsView,
  WriteFolieEventLegalTextPayload,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

/** Quel texte : les CGV d'une société, ou un texte de tout le site. */
export interface LegalTarget {
  readonly kind: FolieEventLegalKind;
  readonly companyId: string | null;
}

export const LEGAL_LABELS: Readonly<Record<FolieEventLegalKind, string>> = {
  sales_terms: 'Conditions générales de vente',
  terms_of_use: 'Conditions générales d’utilisation',
  privacy: 'Politique de confidentialité',
  legal_notice: 'Mentions légales',
};

/** **Les textes légaux du site des billets** : leur brouillon, et ce qui est en ligne. */
@Injectable({ providedIn: 'root' })
export class LegalService {
  private readonly api = inject(FolieEventApi);

  list(): Promise<FolieEventLegalTextsView> {
    return this.api.get(['legal']);
  }

  write(target: LegalTarget, payload: WriteFolieEventLegalTextPayload): Promise<void> {
    return this.api.put(pathOf(target), payload);
  }

  publish(target: LegalTarget, version: number): Promise<void> {
    return this.api.post([...pathOf(target), 'publish'], { version });
  }
}

function pathOf({ kind, companyId }: LegalTarget): readonly string[] {
  return companyId === null ? ['legal', 'site', kind] : ['legal', 'sales-terms', companyId];
}
