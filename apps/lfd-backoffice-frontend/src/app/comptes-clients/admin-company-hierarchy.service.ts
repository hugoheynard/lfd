import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  AttachToParentPayload,
  CollectionForm,
  CollectionFormPayload,
  CompanyFollowAspect,
  CompanyHierarchyView,
  CreatedIdResponse,
  CreateSubAccountPayload,
  FollowAspectPayload,
  GroupWithoutDeliveryPayload,
} from '@lfd/contracts';
import type {
  SetSubAccountNoticeRulePayload,
  SetSubAccountNoticesEnabledPayload,
  SubAccountNoticesView,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';
import { CompanyDetailStore } from './company-cache/company-detail.store';

/**
 * Les **sous-comptes**, vus du back-office (`sous-comptes.md`, lot S2) :
 * créer, rattacher, détacher, suivre un aspect du principal, et la case
 * « Compte de groupe, sans livraison ».
 *
 * Un service à part d'`AdminCompaniesService` : la hiérarchie a ses propres
 * routes, et le tarif suivi vit sur une AUTRE surface (`b2b_pricing`, Q9).
 * Le service ne fait que le transport ; il ne décide d'aucun droit — le
 * serveur refuse, l'écran cache.
 */
@Injectable({ providedIn: 'root' })
export class AdminCompanyHierarchyService {
  private readonly http = inject(HttpClient);
  private readonly details = inject(CompanyDetailStore);

  /**
   * La place d'une société dans la hiérarchie, lue sur sa fiche — il n'existe
   * pas de route dédiée : `GET /admin/companies/:id` la porte (`hierarchy`), lue
   * dans le détail que la fiche partage (`CompanyDetailStore`).
   * `undefined` si la société est inconnue.
   */
  async hierarchyOf(companyId: string): Promise<CompanyHierarchyView | undefined> {
    return (await this.details.get(companyId))?.hierarchy;
  }

  /**
   * Crée un sous-compte de `parentId`. Rend son identifiant. `intentKey` : la
   * clé de l'intention, renvoyée à chaque clic jusqu'au succès.
   */
  async createSubAccount(
    parentId: string,
    payload: CreateSubAccountPayload,
    intentKey: string,
  ): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<CreatedIdResponse>(
        `${this.base(parentId)}/sub-accounts`,
        payload,
        intentOptions(intentKey),
      ),
    );
    return created.id;
  }

  /** Rattache `companyId` comme sous-compte de `parentId`. */
  async attach(companyId: string, parentId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${this.base(companyId)}/parent`, {
        parentId,
      } satisfies AttachToParentPayload),
    );
  }

  /** Détache `companyId` de son principal : toutes ses périodes de suivi se ferment. */
  async detach(companyId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${this.base(companyId)}/parent/detach`, {}));
  }

  /**
   * Suit (ou cesse de suivre) un aspect du principal.
   *
   * `pricing` part sur SA route, derrière le droit de tarification (Q9) ; les
   * deux autres sur celle de la fiche. Une seule entrée pour l'écran, pour
   * qu'aucun appelant n'ait à se souvenir de la différence.
   */
  async setFollowing(
    companyId: string,
    aspect: CompanyFollowAspect,
    following: boolean,
  ): Promise<void> {
    if (aspect === 'pricing') {
      const url = `${this.base(companyId)}/pricing-follow${following ? '' : '/stop'}`;
      await firstValueFrom(this.http.post<void>(url, {}));
      return;
    }
    const url = `${this.base(companyId)}/follows${following ? '' : '/stop'}`;
    await firstValueFrom(this.http.post<void>(url, { aspect } satisfies FollowAspectPayload));
  }

  /** La case « Compte de groupe, sans livraison » (§4, R6). */
  async setGroupWithoutDelivery(companyId: string, enabled: boolean): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${this.base(companyId)}/group-without-delivery`, {
        enabled,
      } satisfies GroupWithoutDeliveryPayload),
    );
  }

  /**
   * La forme de prélèvement d'un site qui suit `billing` (§2.1 ter) : décision
   * datée, à l'instant du geste. Le serveur refuse (`409`) un compte qui paie
   * seul ; reposer la forme en vigueur n'écrit rien.
   */
  async setCollectionForm(companyId: string, form: CollectionForm): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${this.base(companyId)}/collection-form`, {
        form,
      } satisfies CollectionFormPayload),
    );
  }

  /**
   * L'interrupteur et le tableau action × rôle des avis au principal, résolus
   * par le serveur (dérogation sinon défaut) — `plan-notifications-sous-comptes.md` §1.
   */
  async subAccountNotices(companyId: string): Promise<SubAccountNoticesView> {
    return firstValueFrom(
      this.http.get<SubAccountNoticesView>(`${this.base(companyId)}/sub-account-notices`),
    );
  }

  /** Active ou coupe tous les avis du principal ; rien n'est rattrapé à la réactivation. */
  async setSubAccountNoticesEnabled(companyId: string, enabled: boolean): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${this.base(companyId)}/sub-account-notices/enabled`, {
        enabled,
      } satisfies SetSubAccountNoticesEnabledPayload),
    );
  }

  /** Règle UNE cellule du tableau : elle devient une dérogation au défaut. */
  async setSubAccountNotice(
    companyId: string,
    payload: SetSubAccountNoticeRulePayload,
  ): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${this.base(companyId)}/sub-account-notices`, payload),
    );
  }

  /** Efface toutes les dérogations du principal : le défaut s'applique de nouveau. */
  async resetSubAccountNotices(companyId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${this.base(companyId)}/sub-account-notices/reset`, {}),
    );
  }

  private base(companyId: string): string {
    return `${B2B_API_BASE}/admin/companies/${companyId}`;
  }
}
