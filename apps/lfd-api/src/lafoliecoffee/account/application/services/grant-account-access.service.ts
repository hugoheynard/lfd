import { Injectable, Logger } from "@nestjs/common";
import type { MailReceipt } from "@lfd/mailer";

import type { MailSubject } from "../../../../mail/channels/requests/mail-subject.js";
import { isMailAccepted, Mail } from "../../../../mail/channels/requests/mail.js";
import { AppConfig } from "../../../../platform/config/app-config.js";
import { IdentitySubjectUnknownError } from "../../../../platform/shared/errors/identity-errors.js";
import {
  AccountDisabledError,
  AccountEmailUnverifiedError,
} from "../../domain/errors/account-errors.js";
import {
  CompanyMemberRepository,
  type KnownAccount,
} from "../../domain/ports/company-member.repository.js";
import {
  CustomerIdentityPort,
  type ProvisionedIdentity,
} from "../../domain/ports/customer-identity.port.js";
import {
  ensureHolderKeepsOwnership,
  ensureNoRivalOwner,
} from "../../domain/services/company-access.js";
import type { AccessOutcome } from "../../domain/value-objects/access-outcome.js";
import { EmailAddress } from "../../domain/value-objects/email-address.js";
import type { CompanyRole } from "../../domain/value-objects/company-role.js";
import type { AccessOpening, AccountAccessOpener } from "./account-access-opener.js";

/** Qui rattacher, à quelle société, avec quel rôle. */
export interface AccessToGrant {
  readonly companyId: string;
  /** Le nom d'usage de la société, pour l'e-mail — pas pour décider. */
  readonly companyName: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
  readonly role: CompanyRole;
  /** L'id de la fiche du staff qui provisionne — trace, pas autorisation. */
  readonly invitedBy: string;
  /**
   * La clé d'intention du geste qui ouvre l'accès (plan
   * `plan-service-e-mails.md`, revue, cas 4) : elle fait la clé de l'e-mail.
   * Un second clic de même intention ne renvoie rien ; un vrai renvoi en
   * porte une neuve.
   */
  readonly intentKey: string;
}

/** Ce qui s'est réellement passé — dit sans arrondir. */
export interface AccessGranted {
  readonly userId: string;
  /**
   * Laquelle des trois situations. **Reste au serveur** : elle choisit l'e-mail
   * qui part, elle ne remonte pas à l'écran (cf. `AccessOutcome`).
   */
  readonly outcome: AccessOutcome;
  /** Faux si l'e-mail n'est pas parti : le staff doit l'apprendre tout de suite. */
  readonly mailSent: boolean;
}

/**
 * Port d'**ouverture d'accès**, côté application.
 *
 * Abstrait plutôt que concret pour la raison habituelle : le handler dépend de
 * l'intention, pas de l'implémentation qui parle à Auth0 et au mailer — et un
 * test peut la doubler sans monter un fournisseur d'identité.
 */
export abstract class AccountAccessGranter {
  abstract grant(input: AccessToGrant): Promise<AccessGranted>;
}

/**
 * Ouvre un **accès** à l'espace d'une société.
 *
 * Trois situations derrière un seul geste, et c'est tout l'intérêt du service —
 * l'appelant ne peut pas les distinguer au moment où il saisit une adresse :
 *
 * - **personne inconnue** → identité provisionnée, lien de mot de passe envoyé ;
 * - **connue mais sans mot de passe** (`invited`) → **nouveau lien**. C'est
 *   l'état de tout compte ouvert pendant que l'e-mail ne partait pas ; le
 *   traiter comme un client installé lui écrirait « utilisez vos identifiants
 *   habituels » alors qu'il n'en a jamais eu ;
 * - **cliente active** → on **rattache** la société à son espace existant. Lui
 *   refabriquer une identité lui donnerait deux mots de passe pour une seule
 *   adresse. **Seulement si son adresse est prouvée** : sinon, refus nommé.
 *
 * Et deux refus qui valent pour les trois : le détenteur ne se rétrograde pas
 * par ce geste, et une adresse portée par plusieurs comptes n'en désigne aucun.
 *
 * **L'e-mail part tout de suite, par le bloc `mail`** (`sendAndAwaitReceipt`, plan
 * `plan-service-e-mails.md`, S2b) : l'écran lit `mailSent`, et ce service
 * n'écrit dans aucune unité de travail — les écritures du dépôt sont
 * chacune la sienne (vérifié le 2026-11-06), l'envoi vient après elles.
 *
 * **Un e-mail qui ne part pas ne défait pas l'accès.** Le rattachement est en
 * base ; l'annuler pour un canal indisponible ferait perdre le travail du
 * commercial. On le dit (`mailSent`), on le journalise, et on continue — le
 * renvoi est un clic, et il renvoie vraiment quelque chose.
 */
@Injectable()
export class GrantAccountAccess extends AccountAccessGranter implements AccountAccessOpener {
  private readonly logger = new Logger(GrantAccountAccess.name);

  constructor(
    private readonly members: CompanyMemberRepository,
    private readonly identity: CustomerIdentityPort,
    private readonly mail: Mail,
    private readonly config: AppConfig,
  ) {
    super();
  }

  async grant(raw: AccessToGrant): Promise<AccessGranted> {
    const opening = await this.open(raw);
    return { userId: opening.userId, outcome: opening.outcome, mailSent: await opening.announce() };
  }

  /**
   * Ouvre l'accès sans écrire l'e-mail : l'annonce est rendue, à envoyer
   * quand l'appelant a validé ce qui la rend vraie (revue, cas 9).
   */
  async open(raw: AccessToGrant): Promise<AccessOpening> {
    // L'adresse passe par le VALUE OBJECT, ici et pour tous les chemins : c'est
    // le seul goulot par lequel un accès s'ouvre.
    //
    // Sans lui, une adresse **vide** restait une clé de recherche valide — et
    // `findAccountByEmail("")` trouvait bel et bien la personne dont la colonne
    // e-mail est vide, qui devenait alors propriétaire d'une société qui n'est
    // pas la sienne. Le mailer refusait ensuite d'écrire « à blanc », mais le
    // rattachement, lui, était déjà en base : le dernier rempart n'est pas le
    // premier.
    //
    // Normalisée au passage : c'est cette forme-là qui sert de clé, et non ce
    // qu'un commercial a tapé avec une majuscule ou un espace de copier-coller.
    const address = EmailAddress.create(raw.email);
    const input: AccessToGrant = { ...raw, email: address.value };

    const known = await this.members.findAccountByEmail(address);
    if (known === null) {
      return this.openNewAccess(input);
    }
    if (known.status === "disabled") {
      // Une désactivation est une décision : un clic sur « ouvrir l'accès » ne
      // la renverse pas au passage.
      throw new AccountDisabledError(input.email);
    }
    // 🔴 **Deux situations, un seul chemin : personne ne peut se connecter.**
    //
    // `invited` — l'identité existe, le mot de passe n'a jamais été posé.
    // `subject === null` — un INVITÉ au sens du plan `architecture-commande-sans-compte.md`
    // (D1) : il a commandé sans compte, et il n'a **rien** à quoi se connecter.
    //
    // Pas de garde d'adresse ici, et c'est délibéré dans les deux cas : on
    // n'ouvre rien à personne, on envoie un lien À L'ADRESSE. Seule la personne
    // qui lit la boîte peut s'en servir, et le ticket marque alors l'adresse
    // vérifiée (vérifié le 2026-09-14). Le rattachement posé avant n'est donc
    // pas exploitable par qui a tapé l'adresse de quelqu'un d'autre au panier :
    // il ne lui donne aucun moyen d'entrer.
    //
    // ⚠️ Sans cette seconde condition, un invité tomberait sur la garde
    // `emailVerified` plus bas — son statut vaut `active` (D1) et son adresse
    // n'a jamais été prouvée — et « ouvrir un accès à quelqu'un qui a déjà
    // commandé en public » serait un refus définitif, sans geste de sortie. Le
    // plan §4.1 ne nomme que `issuePasswordLink` ; c'est le même chemin, une
    // garde plus tôt.
    if (known.status === "invited" || known.subject === null) {
      return this.reissueLink(known, input);
    }
    if (!known.emailVerified) {
      // Actif sans preuve = inscription libre : n'importe qui a pu taper cette
      // adresse. Le rattacher donnait la société à celui qui l'a tapée, rôle
      // d'administration compris (corrigé le 2026-09-14).
      throw new AccountEmailUnverifiedError(input.email);
    }
    return this.attachToActive(known, input);
  }

  /** Personne inconnue : identité neuve + lien de mot de passe. */
  private async openNewAccess(input: AccessToGrant): Promise<AccessOpening> {
    const provisioned = await this.identity.provision({
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
    });
    const userId = await this.members.createInvited({
      subject: provisioned.subject,
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      invitedBy: input.invitedBy,
    });
    await this.attach(userId, input);
    return this.deliverLink(userId, "identity_created", provisioned.passwordSetupUrl, input);
  }

  /**
   * Connue, mais elle n'a **jamais** posé de mot de passe : on lui en émet un
   * nouveau lien. Un lien est à usage unique et daté — on n'en retrouve pas un,
   * on en fabrique un.
   */
  private async reissueLink(known: KnownAccount, input: AccessToGrant): Promise<AccessOpening> {
    // Le rôle se vérifie AVANT d'émettre le lien : un refus découvert après
    // aurait déjà fabriqué un ticket chez le fournisseur.
    await this.ensureRoleFits(known.userId, input);
    const url = await this.linkForKnown(known, input.email);
    await this.members.attach(known.userId, input.companyId, input.role);
    // Son prénom à ELLE : celui qu'un commercial vient de taper n'a pas à la
    // renommer dans l'e-mail qu'elle reçoit.
    return this.deliverLink(known.userId, "link_reissued", url, {
      ...input,
      firstName: known.firstName,
    });
  }

  /**
   * Un lien pour quelqu'un que nous connaissons — **même si notre `sub` a
   * vieilli**.
   *
   * Le cas se produit dès que nos deux bases divergent : un compte ouvert
   * pendant que l'adaptateur de développement fabriquait des sujets `dev|…`,
   * une identité supprimée chez Auth0, un changement de tenant. Sans reprise, la
   * personne devient **définitivement** injoignable — chaque clic sur « ouvrir
   * l'accès » rendait le même 500, et rien dans le produit ne permettait d'en
   * sortir.
   *
   * La reprise ne devine rien : `provision` est déjà idempotent sur l'adresse
   * (créer, sinon retrouver), donc il rend le `sub` que le fournisseur reconnaît
   * aujourd'hui. On le réécrit chez nous — le pointeur technique, jamais la clé
   * humaine — et le prochain passage n'aura plus rien à réparer.
   */
  private async linkForKnown(known: KnownAccount, email: string): Promise<string> {
    // 🔴 **Un INVITÉ n'a pas de sujet du tout** — il a commandé sans compte, et
    // son identité de connexion n'existe nulle part (plan
    // `architecture-commande-sans-compte.md`, D1 et §4.1). Lui demander un lien pour un
    // sujet nul n'est pas un cas limite : c'est le seul endroit où l'absence de
    // sujet CASSE un chemin qui marche — « le commercial ouvre un accès à
    // quelqu'un qui a déjà commandé en public ».
    //
    // On ouvre donc son identité, au lieu d'en réclamer une qui n'a jamais été
    // ouverte. Rien à distinguer du cas du sujet périmé ci-dessous : les deux se
    // réparent par le même geste, et `provision` est idempotent sur l'adresse.
    if (known.subject === null) {
      // Le compte par son id, jamais par son adresse (`lint:log-no-email`).
      this.logger.log(
        `Ouverture d'une identité pour le compte ${known.userId} — invité sans sujet.`,
      );
      const provisioned = await this.openIdentity(known, email);
      // Le premier `sub` : la fiche DEVIENT un compte (plan bienvenue, §7 S1).
      await this.members.bindGuestSubject(known.userId, provisioned.subject);
      return provisioned.passwordSetupUrl;
    }
    try {
      return await this.identity.issuePasswordLink(known.subject);
    } catch (error) {
      if (!(error instanceof IdentitySubjectUnknownError)) {
        throw error;
      }
      // L'id LOCAL, jamais le `sub` ni l'adresse : ni l'un ni l'autre n'a rien à
      // faire dans un journal de production (`architecture-journalisation.md` §12, §8).
      this.logger.warn(
        `Sujet d'identité périmé pour le compte ${known.userId} — réalignement sur le fournisseur.`,
      );
      return this.adoptIdentity(known, email);
    }
  }

  /**
   * Ouvre — ou **retrouve** — l'identité de cette adresse, et la rattache chez
   * nous.
   *
   * `provision` est idempotent sur l'e-mail : il crée si rien n'existe, rend
   * l'existant sinon. Il sert le compte dont notre sujet a vieilli ; l'invité
   * qui n'en a jamais eu passe par {@link openIdentity} et
   * `bindGuestSubject`, qui pose AUSSI l'instant où la fiche devient un compte
   * (2026-10-11). On réécrit le pointeur technique, jamais la clé humaine.
   *
   * ⚠️ Appelé **uniquement** depuis {@link linkForKnown}, c'est-à-dire sur une
   * personne que le commercial vient de désigner par son adresse — jamais depuis
   * une surface publique. L'idempotence sur l'e-mail est un service ici et
   * serait une faille là-bas : elle laisserait n'importe qui commander sous le
   * compte d'un autre en tapant son adresse (plan §3.2).
   */
  private async adoptIdentity(known: KnownAccount, email: string): Promise<string> {
    const provisioned = await this.openIdentity(known, email);
    await this.members.rebindSubject(known.userId, provisioned.subject);
    return provisioned.passwordSetupUrl;
  }

  /** Ouvre ou retrouve l'identité de cette adresse chez le fournisseur. */
  private openIdentity(known: KnownAccount, email: string): Promise<ProvisionedIdentity> {
    // Son prénom à ELLE : `provision` ne sert ici qu'à ouvrir ou retrouver
    // l'identité, il ne doit pas la renommer avec ce qu'un commercial a tapé.
    return this.identity.provision({ email, firstName: known.firstName, lastName: "" });
  }

  /** Cliente active : une société de plus dans son espace, pas un second compte. */
  private async attachToActive(known: KnownAccount, input: AccessToGrant): Promise<AccessOpening> {
    await this.attach(known.userId, input);
    const announce = (): Promise<boolean> =>
      this.send(known.userId, () =>
        this.mail.sendAndAwaitReceipt({
          to: input.email,
          template: "customer.company-attached",
          // Son prénom à ELLE, pas celui saisi par le commercial.
          data: { firstName: known.firstName, companyName: input.companyName },
          subjects: accessSubjects(known.userId, input.companyId),
          idempotencyKey: this.keyOf("company-attached", known.userId, input),
        }),
      );
    return { userId: known.userId, outcome: "attached", announce };
  }

  /** Rattache (ou aligne le rôle), après avoir vérifié que le rôle tient. */
  private async attach(userId: string, input: AccessToGrant): Promise<void> {
    await this.ensureRoleFits(userId, input);
    await this.members.attach(userId, input.companyId, input.role);
  }

  /**
   * Ni second détenteur, ni détenteur rétrogradé. L'adaptateur ignore déjà la
   * rétrogradation ; la refuser ici la NOMME, au lieu de répondre « accès
   * ouvert » avec un rôle qui n'a pas été posé.
   */
  private async ensureRoleFits(userId: string, input: AccessToGrant): Promise<void> {
    const owner = await this.members.findOwner(input.companyId);
    const ownerId = owner?.userId ?? null;
    ensureNoRivalOwner(input.companyId, input.role, ownerId, userId);
    ensureHolderKeepsOwnership(input.companyId, input.role, ownerId, userId);
  }

  /** Prépare l'envoi du lien de mot de passe, et rend l'issue telle qu'elle est. */
  private deliverLink(
    userId: string,
    outcome: AccessOutcome,
    passwordSetupUrl: string,
    input: AccessToGrant,
  ): AccessOpening {
    const announce = (): Promise<boolean> =>
      this.send(userId, () =>
        this.mail.sendAndAwaitReceipt({
          to: input.email,
          template: "customer.access-opened",
          idempotencyKey: this.keyOf("access-opened", userId, input),
          subjects: accessSubjects(userId, input.companyId),
          data: {
            firstName: input.firstName,
            companyName: input.companyName,
            email: input.email,
            signInUrl: this.emailCodeSignInUrl(input.email),
            passwordSetupUrl,
          },
        }),
      );
    return { userId, outcome, announce };
  }

  /**
   * L'entrée par code de la boutique, que l'invitation propose d'abord — ou
   * `null` sans racine publique configurée, et l'e-mail retombe sur le lien de
   * mot de passe seul.
   *
   * L'adresse invitée voyage dans le **fragment** (`#…`), pour que l'écran de
   * connexion la pré-remplisse : sans elle, l'invité tapait l'adresse qu'il
   * utilise d'habitude et entrait dans un compte neuf, sans société (décidé
   * par Hugo le 2026-12-07). Le fragment n'est envoyé à aucun serveur — ni
   * proxy, ni journal, ni `Referer` — il ne reste que dans l'historique du
   * navigateur.
   */
  private emailCodeSignInUrl(email: string): string | null {
    const root = this.config.clientBaseUrl();
    if (root === null) {
      return null;
    }
    return `${root.replace(/\/+$/u, "")}${EMAIL_CODE_ENTRY_PATH}#${encodeURIComponent(email)}`;
  }

  /**
   * Une clé par INTENTION, sans donnée personnelle (des identifiants opaques)
   * : la clé que l'écran a fabriquée à l'ouverture du dialogue (revue, cas 4).
   * Un double clic garde la même et n'envoie qu'un e-mail ; un vrai renvoi
   * en porte une neuve, et une clé stable par compte tairait ce renvoi.
   */
  private keyOf(mail: string, userId: string, input: AccessToGrant): string {
    return `account.${mail}:${userId}:${input.companyId}:${input.intentKey}`;
  }

  /**
   * Envoie, et rend si c'est **vraiment** parti. Ne relance jamais : l'accès est
   * déjà acquis, et l'échec du canal est une information, pas une raison de
   * défaire.
   *
   * Sans clé de fournisseur, le mailer tourne « à blanc » — il rend le gabarit,
   * le journalise, et n'envoie rien. Il résout donc sans erreur, et répondre
   * `true` ferait annoncer « lien envoyé » à un commercial dont le client
   * n'attendra jamais rien. Le reçu le dit : à blanc, aucun identifiant de
   * fournisseur (`providerId: null`) ; « envoyé » veut donc dire « accepté
   * par Resend », comme avant le passage par le bloc.
   *
   * Le log nomme le COMPTE, jamais l'adresse (lot S2h, comme l'invitation de
   * l'équipe en S2g) : une adresse en clair dans un log de production est une
   * donnée personnelle hors de tout registre.
   */
  private async send(userId: string, deliver: () => Promise<MailReceipt>): Promise<boolean> {
    try {
      const receipt = await deliver();
      return isMailAccepted(receipt);
    } catch (error) {
      this.logger.error(`E-mail d'accès non envoyé au compte ${userId}`, error);
      return false;
    }
  }
}

/**
 * La route de la boutique qui part aussitôt sur la connexion par code
 * (`apps/lfc-ecommerce-frontend/src/app/app.routes.ts`, `connexion/code`).
 * L'adresse suit dans le fragment, jamais dans le chemin ni la requête.
 */
const EMAIL_CODE_ENTRY_PATH = "/connexion/code";

/** Les sujets d'un e-mail d'accès : le compte ouvert ou rattaché, et sa société. */
function accessSubjects(userId: string, companyId: string): readonly MailSubject[] {
  return [
    { type: "account", id: userId },
    { type: "company", id: companyId },
  ];
}
