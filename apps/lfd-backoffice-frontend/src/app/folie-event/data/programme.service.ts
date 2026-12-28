import { inject, Injectable } from '@angular/core';
import type {
  CorrectFolieEventThemePayload,
  CorrectFolieEventVenuePayload,
  DeclareFolieEventThemePayload,
  DeclareFolieEventVenuePayload,
  FolieEventCardAccountsView,
  FolieEventCompanyAccessView,
  FolieEventCompanyView,
  FolieEventCreatedView,
  FolieEventRecordStatus,
  FolieEventThemeView,
  FolieEventVenueView,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

/** Les lieux et les thèmes en service d'une société : ce qu'un formulaire propose. */
export interface ProgrammeChoices {
  readonly venues: readonly FolieEventVenueView[];
  readonly themes: readonly FolieEventThemeView[];
}

/** **Les fiches de base** de Folie Events : sociétés gérées, lieux, thèmes. */
@Injectable({ providedIn: 'root' })
export class ProgrammeService {
  private readonly api = inject(FolieEventApi);

  /** Celles que la personne gère, archivées comprises. */
  companies(): Promise<readonly FolieEventCompanyView[]> {
    return this.api.get(['companies']);
  }

  /** Les comptes de carte prêts à encaisser pour cette société. */
  cardAccountsOf(legalEntityId: string): Promise<FolieEventCardAccountsView> {
    return this.api.get(['companies', legalEntityId, 'card-accounts']);
  }

  companyAccess(): Promise<FolieEventCompanyAccessView> {
    return this.api.get(['company-access']);
  }

  grantCompany(staffUserId: string, legalEntityId: string): Promise<void> {
    return this.api.put(['company-access', staffUserId, 'companies', legalEntityId]);
  }

  revokeCompany(staffUserId: string, legalEntityId: string): Promise<void> {
    return this.api.delete(['company-access', staffUserId, 'companies', legalEntityId]);
  }

  venues(
    status: FolieEventRecordStatus,
    legalEntityId?: string,
  ): Promise<readonly FolieEventVenueView[]> {
    return this.api.get(['venues'], { status, legalEntityId });
  }

  venue(id: string): Promise<FolieEventVenueView> {
    return this.api.get(['venues', id]);
  }

  declareVenue(
    payload: DeclareFolieEventVenuePayload,
    intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return this.api.create(['venues'], payload, intentKey);
  }

  correctVenue(id: string, payload: CorrectFolieEventVenuePayload): Promise<void> {
    return this.api.put(['venues', id], payload);
  }

  moveVenue(id: string, to: 'archive' | 'restore', version: number): Promise<void> {
    return this.api.post(['venues', id, to], { version });
  }

  themes(
    status: FolieEventRecordStatus,
    legalEntityId?: string,
  ): Promise<readonly FolieEventThemeView[]> {
    return this.api.get(['themes'], { status, legalEntityId });
  }

  declareTheme(
    payload: DeclareFolieEventThemePayload,
    intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return this.api.create(['themes'], payload, intentKey);
  }

  correctTheme(id: string, payload: CorrectFolieEventThemePayload): Promise<void> {
    return this.api.put(['themes', id], payload);
  }

  moveTheme(id: string, to: 'archive' | 'restore', version: number): Promise<void> {
    return this.api.post(['themes', id, to], { version });
  }

  duplicateTheme(
    id: string,
    legalEntityId: string,
    intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return this.api.create(['themes', id, 'duplicate'], { legalEntityId }, intentKey);
  }

  async choicesOf(legalEntityId: string): Promise<ProgrammeChoices> {
    const [venues, themes] = await Promise.all([
      this.venues('active', legalEntityId),
      this.themes('active', legalEntityId),
    ]);
    return { venues, themes };
  }
}
