import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  ConfirmCreditorAccountPayload,
  AssignCreditorIdentifierPayload,
  BillingRhythmKind,
  CorrectLegalEntityPayload,
  CreatedIdResponse,
  DeclareLegalEntityPayload,
  InvoiceIssuerView,
  LegalEntityView,
  MandateSchemeUsageView,
  CollectionProcedureMode,
  SetAutoCollectionPayload,
  SetCollectionProcedurePayload,
  SetBillingModeDatesPayload,
  SetBankCollectionLimitsPayload,
  SetCollectionSchedulePayload,
  SetCreditorAccountPayload,
  SetInvoicePaymentTermsPayload,
  SetInvoicePrefixPayload,
  SetMandateDefaultsPayload,
  SetMandateSchemePayload,
  SetPreNotificationPayload,
  SetTransferDueDaysPayload,
  SetLegalEntityArchivedPayload,
} from '@lfd/contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

/**
 * Accès à la surface **staff** des entités juridiques émettrices.
 *
 * Transport pur : aucune règle ici. Ce qu'un écran doit savoir de la complétude
 * d'une entité arrive **déjà répondu** dans la vue (`canCollect`,
 * `missingToCollect`) — recalculer côté front ferait une seconde définition de
 * « complète », et c'est celle que l'utilisateur lit qui dériverait.
 *
 * 🔴 L'IBAN part par `setCreditorAccount` et ne revient jamais : la vue n'en
 * porte que les quatre derniers caractères. Aucune méthode de lecture ne peut
 * le rendre — il n'y en a pas côté serveur.
 */
@Injectable({ providedIn: 'root' })
export class LegalEntitiesService {
  private readonly http = inject(HttpClient);
  private readonly base = `${B2B_API_BASE}/admin/accounting/legal-entities`;

  /** La lecture en vol, partagée : une page et ses cartes la demandent au même instant. */
  private listing: Promise<readonly LegalEntityView[]> | null = null;

  async list(): Promise<readonly LegalEntityView[]> {
    this.listing ??= firstValueFrom(this.http.get<readonly LegalEntityView[]>(this.base)).finally(
      () => {
        this.listing = null;
      },
    );
    return this.listing;
  }

  /**
   * Une entité, lue seule.
   *
   * L'écran de détail passe par ici plutôt que de filtrer `list()` : une fiche
   * ouverte par son URL doit pouvoir répondre « cette entité n'existe pas »,
   * ce qu'un filtre sur une liste ne distingue pas d'une liste vide.
   */
  async one(id: string): Promise<LegalEntityView> {
    return firstValueFrom(this.http.get<LegalEntityView>(`${this.base}/${id}`));
  }

  /**
   * La fiche de mandat SEPA préremplie de notre bloc créancier — un exemple,
   * sans débiteur ni RUM.
   *
   * Le serveur répond **409** quand l'entité ne peut pas encaisser : l'appelant
   * ne propose donc le geste que sur une entité complète, plutôt que d'offrir
   * un bouton dont la seule issue serait un message d'erreur.
   *
   * `inline` bascule le `Content-Disposition` du serveur : c'est la différence
   * entre REGARDER la fiche dans un onglet et l'accumuler dans un dossier de
   * téléchargements. Un seul point d'appel plutôt que deux méthodes — l'URL
   * n'est écrite qu'une fois.
   */
  async sampleMandate(id: string, options: { readonly inline?: boolean } = {}): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${this.base}/${id}/mandat-sepa-exemple.pdf`, {
        responseType: 'blob',
        params: options.inline === true ? { inline: '1' } : {},
      }),
    );
  }

  /** Une fois par intention : la même clé rend la même entité, jamais une seconde. */
  async declare(payload: DeclareLegalEntityPayload, intentKey: string): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<CreatedIdResponse>(this.base, payload, intentOptions(intentKey)),
    );
    return created.id;
  }

  async correct(id: string, payload: CorrectLegalEntityPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}`, payload));
  }

  /** Sans retour : l'agrégat refuse un second ICS, et le serveur répond 409. */
  async assignCreditorIdentifier(
    id: string,
    payload: AssignCreditorIdentifierPayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/creditor-identifier`, payload));
  }

  /**
   * Pose le compte. Le premier est pris tout de suite ; ensuite, la saisie
   * attend la confirmation d'un autre membre — la fiche relue le dit
   * (`pendingCreditorAccount`).
   */
  async setCreditorAccount(id: string, payload: SetCreditorAccountPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/creditor-account`, payload));
  }

  /** Confirme la saisie en attente en ressaisissant son IBAN — refusé à son auteur. */
  async confirmCreditorAccount(
    id: string,
    pendingId: string,
    payload: ConfirmCreditorAccountPayload,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${this.base}/${id}/creditor-account/pending/${encodeURIComponent(pendingId)}/confirm`,
        payload,
      ),
    );
  }

  /** Annule la saisie en attente ; le compte confirmé ne bouge pas. */
  async cancelPendingCreditorAccount(id: string, pendingId: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(
        `${this.base}/${id}/creditor-account/pending/${encodeURIComponent(pendingId)}`,
      ),
    );
  }

  /**
   * Les réglages de mandat de l'entité — zones 20 et 12 du modèle EPC.
   *
   * Sur l'entité et non sur le compte d'un client : ils décrivent ce que NOUS
   * vendons, et la même phrase part sur tous les mandats qu'elle émet.
   */
  async setMandateDefaults(id: string, payload: SetMandateDefaultsPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/mandate-defaults`, payload));
  }

  /**
   * Ce qu'un changement de schéma toucherait : les brouillons de l'entité, qui
   * deviendraient caducs, et ses mandats actifs par schéma, qui gardent le leur.
   *
   * Lu par le dialogue de confirmation AVANT l'écriture : la conséquence se
   * nomme en nombres, pas en généralités.
   */
  async mandateSchemeUsage(id: string): Promise<MandateSchemeUsageView> {
    return firstValueFrom(
      this.http.get<MandateSchemeUsageView>(`${this.base}/${id}/mandate-scheme`),
    );
  }

  /**
   * Le schéma des mandats que l'entité frappera désormais — CORE ou
   * interentreprises.
   *
   * Sa propre route, et pas un champ de `setMandateDefaults` : ce payload-là a
   * des défauts, et un écran ancien qui l'enverrait sans ce champ rebasculerait
   * le schéma sans que personne l'ait décidé (plan `mandat-deux-schemas.md`
   * §3.3).
   */
  async setMandateScheme(id: string, payload: SetMandateSchemePayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/mandate-scheme`, payload));
  }

  /**
   * Attache (ou remplace) le **logo imprimé sur les mandats**.
   *
   * ⚠️ En `multipart`, et sans `Content-Type` posé à la main : `FormData` le
   * fixe lui-même avec la frontière que le corps porte, et l'écraser produit un
   * corps que le serveur ne sait plus découper.
   *
   * Une fois par intention : la même clé ne redépose rien.
   */
  async setLogo(id: string, file: File, intentKey: string): Promise<void> {
    const body = new FormData();
    body.append('file', file);
    await firstValueFrom(
      this.http.post<void>(`${this.base}/${id}/logo`, body, intentOptions(intentKey)),
    );
  }

  /** Retire le logo. Le mandat ressort avec sa cellule vide, et reste valide. */
  async removeLogo(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${this.base}/${id}/logo`));
  }

  /**
   * Le logo courant, en mémoire.
   *
   * Comme l'aperçu de mandat : un `<img src="/admin/…">` partirait **sans le
   * jeton staff** — l'intercepteur ne voit que les requêtes `HttpClient` — et le
   * navigateur afficherait une image cassée.
   */
  async logo(id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${this.base}/${id}/logo`, { responseType: 'blob' }));
  }

  async setPreNotification(id: string, payload: SetPreNotificationPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/pre-notification`, payload));
  }

  /**
   * L'échéance des factures au virement, en jours après l'émission (1 à 45).
   * Figée sur chaque facture à l'émission : le réglage ne touche que les
   * suivantes. 400 hors bornes.
   */
  async setTransferDueDays(id: string, payload: SetTransferDueDaysPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/transfer-due-days`, payload));
  }

  /**
   * Le calendrier de prélèvement : délai de constitution, échéance N, date
   * limite de dépôt. Le refus « N < délai de pré-notification » vient du
   * serveur (409) et s'affiche tel quel.
   */
  async setCollectionSchedule(id: string, payload: SetCollectionSchedulePayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/collection-schedule`, payload));
  }

  /** Les plafonds de la convention d'émission pour un schéma (PL1) — `null` = non renseigné. */
  async setBankCollectionLimits(
    id: string,
    payload: SetBankCollectionLimitsPayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/bank-collection-limits`, payload));
  }

  /** La procédure de prélèvement de la société ; 409 tant qu'un fichier téléchargé attend. */
  async setCollectionProcedure(id: string, mode: CollectionProcedureMode): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${this.base}/${id}/collection-procedure`, {
        mode,
      } satisfies SetCollectionProcedurePayload),
    );
  }

  /** Activer ou désactiver la constitution automatique — un geste à part, journalisé. */
  async setAutoCollection(id: string, payload: SetAutoCollectionPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/auto-collection`, payload));
  }

  /**
   * L'émetteur des factures de l'entité — mentions de paiement et préfixe —,
   * servi par `invoicing` sous `b2b_accounting` seul : la fiche Finance le lit
   * sans passer par la vue du commerce.
   */
  async invoiceIssuer(id: string): Promise<InvoiceIssuerView> {
    return firstValueFrom(this.http.get<InvoiceIssuerView>(`${this.base}/${id}/invoice-issuer`));
  }

  /**
   * Les mentions de paiement de la facture — taux en points de base, indemnité
   * en centimes, escompte en clair ; chacune `null` = « à renseigner ». Un
   * refus de borne revient en 400, nommant le champ.
   */
  async setInvoicePaymentTerms(id: string, payload: SetInvoicePaymentTermsPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/invoice-payment-terms`, payload));
  }

  /**
   * Le préfixe de numéro des factures (lot ZA) — `FA-<préfixe>-AAAA-NNNNNN`.
   * 400 hors de 2 à 6 lettres, 409 s'il est pris par une autre entité ou si
   * l'entité a déjà émis : les mots du serveur nomment le cas.
   */
  async setInvoicePrefix(id: string, payload: SetInvoicePrefixPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/invoice-prefix`, payload));
  }

  /**
   * Les dates d'un mode de facturation (plan `plan-rythme-de-facturation.md`,
   * §16) — elles prennent effet à la prochaine clôture du mode, pour tous ses
   * clients. Un second changement avant la prise d'effet revient en 409, avec
   * les mots du serveur.
   */
  async setBillingModeDates(
    id: string,
    mode: BillingRhythmKind,
    payload: SetBillingModeDatesPayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.base}/${id}/billing-modes/${mode}`, payload));
  }

  /** Retire les dates programmées d'un mode, tant que leur prise d'effet n'est pas atteinte. */
  async cancelScheduledBillingModeDates(id: string, mode: BillingRhythmKind): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`${this.base}/${id}/billing-modes/${mode}/scheduled`),
    );
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${this.base}/${id}/archived`, {
        archived,
      } satisfies SetLegalEntityArchivedPayload),
    );
  }
}
