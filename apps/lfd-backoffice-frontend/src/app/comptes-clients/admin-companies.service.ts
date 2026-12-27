import type {
  InitialCollectionMeansPayload,
  InitialCollectionMeansView,
  PayerMeansToConfirm,
} from '@lfd/backoffice-contracts';
import { GestureIntents, intentOptions, shownOnce } from '../shared/gesture-intents';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  CollectionMeansName,
  AdminCompaniesListQuery,
  BillingModeEntityView,
  AccountHolderPayload,
  DeleteCompanyPayload,
  BillingAddressPayload,
  ChorusRoutingPayload,
  ChorusServicePayload,
  CompanyStatusPayload,
  CompanyWarningsCountView,
  CompanyMemberInvitedView,
  CompanyMemberView,
  AdditionalContactPayloadInput,
  AdminCreateCompanyPayloadInput,
  ContactPayloadInput,
  CreatedIdResponse,
  IssuedPasswordLinkView,
  DeferredTerm,
  DeliveryAddressPayload,
  ExternalOrderNumberScopePayload,
  ExternalOrderNumberScopeView,
  FulfillmentPreferencePayload,
  GrantTermsPayload,
  InitialPayerBillingModePayload,
  InitialPayerBillingModeView,
  InviteCompanyMemberPayload,
  SeparateInvoiceChoiceView,
  SetSeparateInvoiceChoicePayload,
  UpdateIdentityPayload,
} from '@lfd/contracts';
import type {
  CertifyKbisPayload,
  HolderTransferredView,
  NoteCompanyContactPayload,
} from '@lfd/backoffice-contracts';
import type { CompanyContactDraft, CompanyIdentityDraft } from '@lfd/b2b-ui/company';

import { B2B_API_BASE } from '../api/api-config';
import { revisionOptions } from './sheet-revision';
import type {
  AdminCompany,
  AdminCompanyDetail,
  CompanyOpened,
  HolderAttached,
  HolderTransferred,
} from './admin-company';

/**
 * Accès à la surface **admin** du backend B2B.
 *
 * Auth : rien ici. Le jeton staff (Invariant C — jamais le token client) est
 * attaché par `staffAuthInterceptor`, qui sait seul d'où il vient : du shell
 * quand l'app est embarquée, de sa propre session Auth0 sinon.
 *
 * Les **mutations** (Porte B) complètent une société à la place du client — elles
 * n'ont pas de mur membership côté backend (le staff n'est membre de rien), la
 * porte est l'auth staff. Le service ne fait que le transport ; la fiche
 * (container) enchaîne rechargement + toast.
 */
@Injectable({ providedIn: 'root' })
export class AdminCompaniesService {
  private readonly http = inject(HttpClient);
  /** Une clé par lien voulu, par personne ; oubliée une fois le lien montré. */
  private readonly linkIntents = new GestureIntents();

  async list(): Promise<readonly AdminCompany[]> {
    return firstValueFrom(
      this.http.get<readonly AdminCompany[]>(`${B2B_API_BASE}/admin/companies`),
    );
  }

  /** Tous les comptes en CSV ; en `blob`, pour garder le BOM qu'attend le tableur. */
  exportCsv(): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${B2B_API_BASE}/admin/companies/export.csv`, { responseType: 'blob' }),
    );
  }

  /**
   * Les comptes **supprimés** seulement — le segment « Supprimés » de la liste.
   * `list()` ne les rend pas : le serveur les écarte de la liste par défaut.
   */
  async listArchived(): Promise<readonly AdminCompany[]> {
    return firstValueFrom(
      this.http.get<readonly AdminCompany[]>(`${B2B_API_BASE}/admin/companies`, {
        params: { archived: 'only' } satisfies AdminCompaniesListQuery,
      }),
    );
  }

  /**
   * Le nombre d'avertissements du portefeuille, pour le compteur du menu —
   * sans télécharger la liste (`GET /admin/companies/warnings-count`).
   */
  async warningsCount(): Promise<number> {
    const view = await firstValueFrom(
      this.http.get<CompanyWarningsCountView>(`${B2B_API_BASE}/admin/companies/warnings-count`),
    );
    return view.count;
  }

  /** La **fiche** d'une société (état d'activation complet). `undefined` si l'id est inconnu (404). */
  async getById(id: string): Promise<AdminCompanyDetail | undefined> {
    try {
      return await firstValueFrom(
        this.http.get<AdminCompanyDetail>(`${B2B_API_BASE}/admin/companies/${id}`),
      );
    } catch (error) {
      if (isNotFound(error)) {
        return undefined;
      }
      throw error;
    }
  }

  /**
   * Ouvre un compte client : son identité, et son **détenteur s'il est déjà
   * connu**. Le staff saisit tout — il n'y a pas de profil créateur d'où dériver
   * le contact, contrairement au self-signup client.
   *
   * `contact` absent ouvre le compte sur sa seule enseigne : le commercial a le
   * client au téléphone et n'a pas encore l'adresse du gérant. Le détenteur se
   * rattache ensuite par {@link attachHolder}.
   *
   * La réponse dit ce qui est arrivé à l'**accès** — le serveur seul le sait :
   * l'adresse appartenait-elle déjà à un client, et l'e-mail est-il parti.
   */
  async create(input: {
    readonly identity: CompanyIdentityDraft;
    readonly contact?: CompanyContactDraft | undefined;
    readonly intentKey: string;
    /** `false` : le détenteur est ouvert sans e-mail (enseigne démarchée). */
    readonly announceHolder?: boolean | undefined;
  }): Promise<CompanyOpened> {
    const body: AdminCreateCompanyPayloadInput = {
      ...input.identity,
      primaryContact: input.contact,
      ...(input.announceHolder === false ? { announceHolder: false } : {}),
    };
    return firstValueFrom(
      this.http.post<CompanyOpened>(
        `${B2B_API_BASE}/admin/companies`,
        body,
        intentOptions(input.intentKey),
      ),
    );
  }

  /**
   * Rattache le **détenteur** d'un compte ouvert sans lui.
   *
   * Distinct d'`inviteMember` : celui-ci ouvre un accès à quelqu'un de plus,
   * celui-là **désigne** la personne du compte. Le serveur reconnaît l'adresse
   * si elle a déjà un espace chez nous, et la société vient l'y rejoindre.
   */
  async attachHolder(
    companyId: string,
    payload: AccountHolderPayload,
    intentKey: string,
  ): Promise<HolderAttached> {
    return firstValueFrom(
      this.http.post<HolderAttached>(
        `${B2B_API_BASE}/admin/companies/${companyId}/holder`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * **Change l'adresse du détenteur** — c'est-à-dire transfère la détention au
   * compte de la nouvelle adresse (créé s'il n'existe pas). L'ancien détenteur
   * reste gestionnaire.
   *
   * Porte les deux en-têtes : la révision lue (`If-Match`, la fiche change) et
   * la clé d'intention (`Idempotency-Key`, un e-mail d'accès peut partir).
   */
  async transferHolder(
    companyId: string,
    payload: CompanyContactDraft,
    revision: number | null,
    intentKey: string,
  ): Promise<HolderTransferred> {
    let headers = intentOptions(intentKey).headers;
    const ifMatch = revisionOptions(revision).headers?.get('If-Match');
    if (ifMatch !== undefined && ifMatch !== null) {
      headers = headers.set('If-Match', ifMatch);
    }
    return firstValueFrom(
      this.http.post<HolderTransferredView>(
        `${B2B_API_BASE}/admin/companies/${companyId}/holder/transfer`,
        payload satisfies ContactPayloadInput,
        { headers },
      ),
    );
  }

  /** Les personnes qui **accèdent** à l'espace de cette société. */
  async listMembers(companyId: string): Promise<readonly CompanyMemberView[]> {
    return firstValueFrom(
      this.http.get<readonly CompanyMemberView[]>(
        `${B2B_API_BASE}/admin/companies/${companyId}/members`,
      ),
    );
  }

  /**
   * Ouvre un accès — au détenteur, ou à un collègue.
   *
   * **Idempotent sur l'adresse** : ré-inviter quelqu'un ne crée pas de doublon,
   * ça lui renvoie l'e-mail d'accès. C'est ce qui fait que « Renvoyer l'e-mail d'accès » et
   * « Inviter » sont le même appel.
   */
  async inviteMember(
    companyId: string,
    payload: InviteCompanyMemberPayload,
    intentKey: string,
  ): Promise<CompanyMemberInvitedView> {
    return firstValueFrom(
      this.http.post<CompanyMemberInvitedView>(
        `${B2B_API_BASE}/admin/companies/${companyId}/members`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * **Note un contact** avec la société (mode, jour, note courte) : le geste
   * qui la fait passer « Contactée » au suivi commercial. Une fois par
   * intention — un double clic ne note pas deux échanges.
   */
  async noteContact(
    companyId: string,
    payload: NoteCompanyContactPayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/noted-contacts`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** **Annule un contact** noté par erreur : il ne compte plus nulle part. */
  async withdrawContact(companyId: string, contactId: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/noted-contacts/${contactId}`,
      ),
    );
  }

  /** Édite le **détenteur** du compte (contact principal, aplati sur la société). */
  async updatePrimaryContact(
    companyId: string,
    payload: CompanyContactDraft,
    revision: number | null,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/contact`,
        payload satisfies ContactPayloadInput,
        revisionOptions(revision),
      ),
    );
  }

  /**
   * Ajoute un interlocuteur additionnel au carnet d'adresses. `intentKey` : la
   * clé de l'intention, renvoyée à chaque clic jusqu'au succès.
   */
  async addContact(
    companyId: string,
    payload: AdditionalContactPayloadInput,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<CreatedIdResponse>(
        `${B2B_API_BASE}/admin/companies/${companyId}/contacts`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Remplace un interlocuteur additionnel. */
  async updateContact(
    companyId: string,
    contactId: string,
    payload: AdditionalContactPayloadInput,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/contacts/${contactId}`,
        payload,
      ),
    );
  }

  /** Retire un interlocuteur additionnel. */
  async removeContact(companyId: string, contactId: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`${B2B_API_BASE}/admin/companies/${companyId}/contacts/${contactId}`),
    );
  }

  /** Dépose (ou remplace) le KBIS — multipart, une fois par intention. */
  async uploadKbis(companyId: string, file: File, intentKey: string): Promise<void> {
    const body = new FormData();
    body.append('file', file);
    await firstValueFrom(
      this.http.put<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/kbis`,
        body,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Récupère l'extrait en **blob** — l'endpoint est authentifié, un `<a href>`
   * ne porterait pas le jeton. L'appelant décide de l'ouvrir ou de l'enregistrer.
   */
  fetchKbis(companyId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${B2B_API_BASE}/admin/companies/${companyId}/kbis`, {
        responseType: 'blob',
      }),
    );
  }

  /**
   * **Certifie** le KBIS : un agent a ouvert l'extrait et l'a confronté à
   * l'identité enregistrée. C'est ce geste qui débloque l'activation — le dépôt
   * seul ne prouve rien. Le serveur refuse (404) s'il n'y a rien à certifier, et
   * garde qui a certifié.
   *
   * `issuedOn` (AAAA-MM-JJ) est la date de délivrance lue en tête de l'extrait :
   * le serveur l'exige, refuse une date future ou impossible, et accepte un
   * extrait ancien — c'est à l'agent d'en juger.
   */
  async certifyKbis(companyId: string, issuedOn: string, intentKey: string): Promise<void> {
    const payload: CertifyKbisPayload = { issuedOn };
    await firstValueFrom(
      this.http.post<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/kbis/certification`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /**
   * Pose la **fiche Chorus Pro** d'un organisme public, relevée dans l'annuaire.
   * Sans clé d'intention : le geste écrit l'état entier, le rejouer ne change
   * rien. Le serveur refuse (409) une société dont la forme n'est pas publique.
   */
  async setChorusRouting(companyId: string, payload: ChorusRoutingPayload): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${B2B_API_BASE}/admin/companies/${companyId}/chorus-routing`, payload),
    );
  }

  /**
   * Pose la fiche du service Chorus d'une société qui commande — code service
   * et engagement en cours —, réécrite en entier. Le geste est idempotent au
   * serveur : la rejouer retrouve la même fiche.
   */
  async setChorusService(companyId: string, payload: ChorusServicePayload): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${B2B_API_BASE}/admin/companies/${companyId}/chorus-service`, payload),
    );
  }

  /**
   * **« Ce client donne une référence de commande »** : la valeur propre de la
   * société, ce que la passation lui applique et, pour un principal, chacun de
   * ses sites. `404` pour une société inconnue.
   */
  externalOrderNumberScope(companyId: string): Promise<ExternalOrderNumberScopeView> {
    return firstValueFrom(
      this.http.get<ExternalOrderNumberScopeView>(
        `${B2B_API_BASE}/admin/companies/${encodeURIComponent(companyId)}/external-order-number`,
      ),
    );
  }

  /**
   * Règle la société et les sites cités ; un site absent de la liste n'est pas
   * touché. Sans clé d'intention : le geste pose un état, le rejouer ne change
   * rien au serveur.
   */
  async setExternalOrderNumberScope(
    companyId: string,
    payload: ExternalOrderNumberScopePayload,
  ): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${B2B_API_BASE}/admin/companies/${encodeURIComponent(companyId)}/external-order-number`,
        payload,
      ),
    );
  }

  /**
   * **« Ce client peut demander une facture à part »** : le réglage de la
   * société, et le principal sur la fiche duquel il s'ouvre quand c'est lui qui
   * paie. `404` pour une société inconnue.
   */
  separateInvoiceChoice(companyId: string): Promise<SeparateInvoiceChoiceView> {
    return firstValueFrom(
      this.http.get<SeparateInvoiceChoiceView>(
        `${B2B_API_BASE}/admin/companies/${encodeURIComponent(companyId)}/separate-invoice-choice`,
      ),
    );
  }

  /**
   * Ouvre ou ferme le choix. Sans clé d'intention : le geste pose un état, le
   * rejouer ne change rien au serveur.
   */
  async setSeparateInvoiceChoice(
    companyId: string,
    payload: SetSeparateInvoiceChoicePayload,
  ): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${B2B_API_BASE}/admin/companies/${encodeURIComponent(companyId)}/separate-invoice-choice`,
        payload,
      ),
    );
  }

  /** Retire la certification — un clic de trop doit pouvoir se défaire. */
  async revokeKbisCertification(companyId: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`${B2B_API_BASE}/admin/companies/${companyId}/kbis/certification`),
    );
  }

  /**
   * Corrige une adresse de livraison **déjà posée**.
   *
   * Sans elle, le staff ne pouvait qu'en *ajouter* une : un code d'accès changé
   * se réglait en créant un doublon, ou en attendant que le client s'en occupe.
   */
  async updateDelivery(
    companyId: string,
    addressId: string,
    payload: DeliveryAddressPayload,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/delivery-addresses/${addressId}`,
        payload,
      ),
    );
  }

  /** Désigne l'adresse de livraison par défaut. */
  async setDefaultDelivery(companyId: string, addressId: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/delivery-addresses/${addressId}/default`,
        {},
      ),
    );
  }

  /** Archive une adresse de livraison — jamais de suppression physique. */
  async removeDelivery(companyId: string, addressId: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/delivery-addresses/${addressId}`,
      ),
    );
  }

  /**
   * Pose la **préférence d'acheminement**. Elle ne conditionne rien : c'est un
   * défaut offert au panier, que le client peut écarter.
   */
  async preferFulfillment(
    companyId: string,
    payload: FulfillmentPreferencePayload,
    revision: number | null,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/fulfillment-preference`,
        payload,
        revisionOptions(revision),
      ),
    );
  }

  /** Édite l'identité souple (enseigne + n° de TVA). */
  async updateIdentity(
    companyId: string,
    payload: UpdateIdentityPayload,
    revision: number | null,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/identity`,
        payload,
        revisionOptions(revision),
      ),
    );
  }

  /**
   * Fabrique un lien de mot de passe **frais** pour une personne en attente —
   * le repli quand l'e-mail n'est pas parti. Même route que la file.
   */
  async issueAccessLink(userId: string): Promise<IssuedPasswordLinkView> {
    return shownOnce(this.linkIntents, userId, (key) =>
      firstValueFrom(
        this.http.post<IssuedPasswordLinkView>(
          `${B2B_API_BASE}/admin/access-pending/${userId}/link`,
          {},
          intentOptions(key),
        ),
      ),
    );
  }

  /** Fixe la condition de règlement **convenue** (solde la demande client). */
  async grantTerms(
    companyId: string,
    grantedTerms: readonly DeferredTerm[],
    revision: number | null,
    collectionMeans: CollectionMeansName | null = null,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/granted-terms`,
        {
          grantedTerms: [...grantedTerms],
          ...(collectionMeans === null ? {} : { collectionMeans }),
        } satisfies GrantTermsPayload,
        revisionOptions(revision),
      ),
    );
  }

  /** Les clients au compte dont personne n'a choisi le moyen de paiement (droit sociétés). */
  async meansToConfirm(): Promise<readonly PayerMeansToConfirm[]> {
    return firstValueFrom(
      this.http.get<readonly PayerMeansToConfirm[]>(
        `${B2B_API_BASE}/admin/companies/collection-means/to-confirm`,
      ),
    );
  }

  /** Le premier choix du moyen de paiement au compte, fait ou à faire (droit sociétés). */
  async initialCollectionMeans(companyId: string): Promise<InitialCollectionMeansView> {
    return firstValueFrom(
      this.http.get<InitialCollectionMeansView>(this.initialMeansUrl(companyId)),
    );
  }

  /** Confirme le moyen d'un client **déjà** au compte ; en accordant, il part avec l'accord. */
  async confirmCollectionMeans(companyId: string, means: CollectionMeansName): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(this.initialMeansUrl(companyId), {
        means,
      } satisfies InitialCollectionMeansPayload),
    );
  }

  private initialMeansUrl(companyId: string): string {
    return `${B2B_API_BASE}/admin/companies/${encodeURIComponent(companyId)}/collection-means/initial`;
  }

  /** Enregistre l'unique adresse de facturation. */
  async saveBilling(companyId: string, payload: BillingAddressPayload): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(
        `${B2B_API_BASE}/admin/companies/${companyId}/billing-address`,
        payload,
      ),
    );
  }

  /** Active le compte (`pending → active`). Le gate (pièces requises) est serveur. */
  /**
   * Pose le **premier** mode de facturation d'un compte, à l'ouverture ou à
   * l'activation, sous le droit sociétés. Refuse en 409
   * `accounting.payer_mode.already_chosen` si un mode est déjà choisi.
   */
  /**
   * Ce que le premier choix du mode lit pour un compte existant, sous le droit
   * sociétés : les entités en service, le mode déjà choisi chez chacune, et si
   * le compte en a un à choisir (pas un site facturé chez son principal).
   */
  async initialBillingMode(companyId: string): Promise<InitialPayerBillingModeView> {
    return firstValueFrom(
      this.http.get<InitialPayerBillingModeView>(
        `${B2B_API_BASE}/admin/companies/${encodeURIComponent(companyId)}/billing-mode/initial`,
      ),
    );
  }

  /**
   * Les entités émettrices en service, pour le choix du mode à l'ouverture
   * d'un compte (la société n'existe pas encore), sous le droit sociétés.
   */
  async billingModeEntities(): Promise<readonly BillingModeEntityView[]> {
    return firstValueFrom(
      this.http.get<readonly BillingModeEntityView[]>(
        `${B2B_API_BASE}/admin/companies/billing-mode/entities`,
      ),
    );
  }

  async setInitialBillingMode(
    companyId: string,
    payload: InitialPayerBillingModePayload,
  ): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${B2B_API_BASE}/admin/companies/${encodeURIComponent(companyId)}/billing-mode/initial`,
        payload,
      ),
    );
  }

  async activate(companyId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${B2B_API_BASE}/admin/companies/${companyId}/activate`, null),
    );
  }

  /**
   * **Réactive** un compte suspendu. Réservé à la suspension décidée par un
   * humain : celle qu'a provoquée le retrait de vérification du KBIS se lève
   * toute seule à la re-vérification, sans passer par ici.
   */
  async reactivate(companyId: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${B2B_API_BASE}/admin/companies/${companyId}/status`, {
        action: 'reactivate',
        reason: '',
      } satisfies CompanyStatusPayload),
    );
  }

  /**
   * **Supprime** un compte créé par erreur ou en double (suppression douce :
   * rien n'est effacé). Le serveur refuse un compte qui a des commandes, un site, ou
   * un principal qui a des sites. Route `@Idempotent` : pas de clé d'intention.
   */
  async delete(companyId: string, reason: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${B2B_API_BASE}/admin/companies/${companyId}/delete`, {
        reason,
      } satisfies DeleteCompanyPayload),
    );
  }

  /** **Restaure** un compte supprimé : il revient dans les listes, son statut intact. */
  async restore(companyId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${B2B_API_BASE}/admin/companies/${companyId}/restore`, null),
    );
  }

  /**
   * **Suspend** ou **résilie** un compte, avec un motif. La résiliation est
   * terminale : le serveur refuse ensuite toute transition.
   */
  async closeDown(
    companyId: string,
    action: 'suspend' | 'terminate',
    reason: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${B2B_API_BASE}/admin/companies/${companyId}/status`, {
        action,
        reason,
      } satisfies CompanyStatusPayload),
    );
  }

  /** Ajoute une adresse de livraison. */
  async addDelivery(
    companyId: string,
    payload: DeliveryAddressPayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<CreatedIdResponse>(
        `${B2B_API_BASE}/admin/companies/${companyId}/delivery-addresses`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }
}

/** Vrai si l'erreur HTTP est un 404 (société inconnue). */
function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 404;
}
