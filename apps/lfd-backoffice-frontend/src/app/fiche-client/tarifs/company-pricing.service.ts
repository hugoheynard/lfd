import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  AffectedRulesResponse,
  AmendCompanyMercurialePayload,
  AmendedMercurialeResponse,
  CloseCompanyMercurialePayload,
  CompanyPricingView,
  CorrectMercurialeWindowPayload,
  MercurialeDraftResponse,
  MercurialeAmendmentPreviewView,
  MercurialeDraftView,
  PoseCompanyMercurialePayload,
  RenameCompanyMercurialePayload,
  SaveMercurialeDraftPayload,
} from '@lfd/contracts';
import type { CustomerCataloguePricesView } from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../../api/api-config';
import { intentOptions } from '../../shared/gesture-intents';

/**
 * **La tarification d'un compte** — ce qu'il paie, et ce qu'on lui pose.
 *
 * Les trois appels visent la surface `b2b_pricing` et non `b2b_companies` : la
 * fiche s'ouvre avec le second, que portent aussi la comptabilité et le
 * support, et brancher les prix négociés dessus les leur donnerait. L'onglet est
 * donc caché à qui n'a pas le droit de la tarification — personne ne gagne un
 * accès, personne n'en perd.
 */
@Injectable({ providedIn: 'root' })
export class CompanyPricingService {
  private readonly http = inject(HttpClient);
  private readonly base = `${B2B_API_BASE}/admin/pricing/companies`;

  private path(companyId: string, suffix = ''): string {
    return `${this.base}/${encodeURIComponent(companyId)}${suffix}`;
  }

  /** Ce que ce client paie **aujourd'hui**, et ses mercuriales. */
  async read(companyId: string): Promise<CompanyPricingView> {
    return firstValueFrom(this.http.get<CompanyPricingView>(this.path(companyId)));
  }

  /**
   * **Tout le catalogue au prix de ce client, aujourd'hui** — mercuriale,
   * remise générale et promotions en cours comprises, lu sur son rayon.
   */
  async cataloguePrices(companyId: string): Promise<CustomerCataloguePricesView> {
    return firstValueFrom(
      this.http.get<CustomerCataloguePricesView>(this.path(companyId, '/catalogue-prices')),
    );
  }

  /**
   * Rend le nombre de règles écrites — une ligne, une règle. `intentKey` : la
   * clé fabriquée à l'ouverture de la composition, renvoyée à chaque clic ; un
   * second envoi de même clé rend la réponse d'origine sans reposer.
   */
  async pose(
    companyId: string,
    payload: PoseCompanyMercurialePayload,
    intentKey: string,
  ): Promise<AffectedRulesResponse> {
    return firstValueFrom(
      this.http.post<AffectedRulesResponse>(
        this.path(companyId, '/mercuriale'),
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Clore une mercuriale en cours. `POST` et non `DELETE` : rien n'est supprimé,
   * ses règles sont archivées et une lecture datée d'avant les retrouve.
   */
  async close(
    companyId: string,
    payload: CloseCompanyMercurialePayload,
  ): Promise<AffectedRulesResponse> {
    return firstValueFrom(
      this.http.post<AffectedRulesResponse>(this.path(companyId, '/mercuriale/close'), payload),
    );
  }

  /**
   * **Amender une mercuriale** : un avenant daté qui ajoute un prix ou arrête
   * une ligne, sans réécrire la grille (`documentation/pricing/mercuriales/l-avenant-date.md`).
   * Une fois par `intentKey` : un second envoi de même clé rend le même avenant.
   */
  async amend(
    companyId: string,
    mercurialeId: string,
    payload: AmendCompanyMercurialePayload,
    intentKey: string,
  ): Promise<AmendedMercurialeResponse> {
    return firstValueFrom(
      this.http.post<AmendedMercurialeResponse>(
        this.path(companyId, `/mercuriale/${encodeURIComponent(mercurialeId)}/amendments`),
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * **L'aperçu d'un avenant** : ce que le client paierait avec et sans, à la
   * date d'effet, et l'état de la mercuriale à cette date. Une lecture —
   * appelée à l'ouverture, à la vérification et sur « Recalculer », jamais à
   * la frappe (la base de production est facturée à l'opération).
   */
  async previewAmendment(
    companyId: string,
    mercurialeId: string,
    payload: AmendCompanyMercurialePayload,
  ): Promise<MercurialeAmendmentPreviewView> {
    return firstValueFrom(
      this.http.post<MercurialeAmendmentPreviewView>(
        this.path(companyId, `/mercuriale/${encodeURIComponent(mercurialeId)}/amendments/preview`),
        payload,
      ),
    );
  }

  /**
   * **Renommer une mercuriale.**
   *
   * Le geste a l'air anodin et ne l'est pas : faute d'identité en base, le
   * libellé est la moitié de la clé qui recolle ses règles. Le serveur les
   * renomme toutes d'un coup, et refuse un nom déjà pris sur la même fenêtre —
   * les deux mercuriales se confondraient à la lecture suivante.
   */
  async rename(
    companyId: string,
    payload: RenameCompanyMercurialePayload,
  ): Promise<AffectedRulesResponse> {
    return firstValueFrom(
      this.http.post<AffectedRulesResponse>(this.path(companyId, '/mercuriale/rename'), payload),
    );
  }

  /**
   * **Corriger les dates d'une mercuriale à venir.** Rien n'est rendu : la
   * fiche se relit, c'est la lecture qui fait foi. Une fois par `intentKey`.
   */
  async correctWindow(
    companyId: string,
    mercurialeId: string,
    payload: CorrectMercurialeWindowPayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        this.path(companyId, `/mercuriale/${encodeURIComponent(mercurialeId)}/window`),
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * **Le brouillon en cours**, ou `null`.
   *
   * La réponse est enveloppée : un `null` nu part en corps vide, et « pas de
   * brouillon » cesserait de se distinguer de « pas de corps ».
   */
  async draft(companyId: string): Promise<MercurialeDraftView | null> {
    const body = await firstValueFrom(
      this.http.get<MercurialeDraftResponse>(this.path(companyId, '/mercuriale/draft')),
    );
    return body.draft;
  }

  /** Enregistre — un brouillon par compte, et il se remplace entier. */
  async saveDraft(companyId: string, payload: SaveMercurialeDraftPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(this.path(companyId, '/mercuriale/draft'), payload));
  }

  /** Jette le brouillon. Silencieux s'il n'y en a pas : l'état visé est atteint. */
  async discardDraft(companyId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(this.path(companyId, '/mercuriale/draft')));
  }
}
