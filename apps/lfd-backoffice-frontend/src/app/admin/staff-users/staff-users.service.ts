import { GestureIntents, intentOptions, shownOnce } from '../../shared/gesture-intents';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AGENT_TOOL_HEADER } from '@lfd/backoffice-contracts';
import type { InvitationSentResponse, IssuedLinkResponse } from '@lfd/contracts';
import type {
  CreatedStaffUserResponse,
  StaffStatusChange,
  StaffUserPayload,
  StaffUserView,
  UpdateStaffUserPayload,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../../api/api-config';

/**
 * Annuaire **staff** (back-office) — CRUD entièrement staff-gated (aucune surface
 * publique). Source de vérité **locale** : c'est cette table qui décide des
 * accès, Auth0 ne dit que « qui es-tu ».
 */
@Injectable({ providedIn: 'root' })
export class StaffUsersService {
  private readonly http = inject(HttpClient);
  /** Une clé par lien voulu, par personne ; oubliée une fois le lien montré. */
  private readonly linkIntents = new GestureIntents();

  /** Liste les users staff (triés par nom). Staff-gated. */
  async list(): Promise<readonly StaffUserView[]> {
    return firstValueFrom(
      this.http.get<readonly StaffUserView[]>(`${B2B_API_BASE}/admin/staff-users`),
    );
  }

  /** Crée un user staff. */
  async create(payload: StaffUserPayload, intentKey: string): Promise<CreatedStaffUserResponse> {
    return firstValueFrom(
      this.http.post<CreatedStaffUserResponse>(
        `${B2B_API_BASE}/admin/staff-users`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Édite un user staff. `agentTool` — posé par un outil agent seulement
   * (`x-lfd-agent-tool`), avec la précondition `expectedUpdatedAt` dans la
   * charge ; l'écran ne passe ni l'un ni l'autre.
   */
  async update(id: string, payload: UpdateStaffUserPayload, agentTool?: string): Promise<void> {
    const headers =
      agentTool === undefined ? undefined : new HttpHeaders({ [AGENT_TOOL_HEADER]: agentTool });
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/staff-users/${id}`,
        payload,
        headers === undefined ? {} : { headers },
      ),
    );
  }

  /**
   * Suspend une personne, ou la réintègre. Geste distinct de l'édition : on ne
   * ferme pas un accès en enregistrant un formulaire de coordonnées.
   */
  async setStatus(id: string, change: StaffStatusChange, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/staff-users/${id}/status`,
        change,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Invite une personne, ou lui **renvoie** un lien : c'est le même appel. Le
   * serveur sait déjà lequel des deux s'applique, selon qu'une identité existe.
   * L'écran n'a pas à le deviner — il se tromperait dès qu'un second onglet est
   * ouvert sur la même fiche.
   */
  async invite(id: string, intentKey: string): Promise<InvitationSentResponse> {
    return firstValueFrom(
      this.http.post<InvitationSentResponse>(
        `${B2B_API_BASE}/admin/staff-users/${id}/invitation`,
        {},
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Fabrique un lien **sans l'envoyer**, pour le remettre de la main à la main.
   *
   * Le canal e-mail muet n'est pas le seul cas : donner le lien de vive voix au
   * téléphone est une façon normale de dépanner quelqu'un. Le lien vaut prise de
   * contrôle du compte — il ne se stocke jamais, il se refabrique à la demande,
   * et le neuf tue le précédent.
   */
  async issueLink(id: string): Promise<IssuedLinkResponse> {
    return shownOnce(this.linkIntents, id, (key) =>
      firstValueFrom(
        this.http.post<IssuedLinkResponse>(
          `${B2B_API_BASE}/admin/staff-access-pending/${id}/link`,
          {},
          intentOptions(key),
        ),
      ),
    );
  }
}
