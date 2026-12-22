import type { SocietyConsentAnswer } from "@lfd/contracts";
import type { LoginMethodsView } from "@lfd/shop-contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { CurrentUser } from "../../../platform/auth/current-user.decorator.js";
import type { Principal } from "../../../platform/auth/principal.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { DeclareMyEstablishmentCommand } from "../application/commands/declare-my-establishment.command.js";
import { LinkLoginMethodCommand } from "../application/commands/link-login-method.command.js";
import { RequestPasswordResetCommand } from "../application/commands/request-password-reset.command.js";
import { RevokeLoginMethodCommand } from "../application/commands/revoke-login-method.command.js";
import { ListMyLoginMethodsQuery } from "../application/queries/list-my-login-methods.query.js";
import { UpdateMyProfileCommand } from "../application/commands/update-my-profile.command.js";
import { UpdateNavPreferencesCommand } from "../application/commands/update-nav-preferences.command.js";
import { GetMyAccountQuery } from "../application/queries/get-my-account.query.js";
import type { AccountView } from "../domain/ports/account.reader.js";
import type { SignupConsent } from "../application/services/account-marketing-consent.js";
import type { NavPreferencesPatch } from "../domain/value-objects/nav-preferences.js";
import { featureSubjectOf } from "../../feature-access/http/feature-subject.js";
import { PasswordLinkThrottleGuard } from "./password-link-throttle.guard.js";
import {
  declareEstablishmentPayloadSchema,
  type DeclareEstablishmentPayload,
  linkLoginMethodPayloadSchema,
  type LinkLoginMethodPayload,
  updateNavPrefsPayloadSchema,
  type UpdateNavPrefsPayload,
  updateProfilePayloadSchema,
  type UpdateProfilePayload,
} from "@lfd/contracts";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AcceptedReplay } from "../../../platform/shared/http/accepted-replay.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";

/** Ce que la porte pro renvoie : la société ouverte, de quoi relire `/me`. */
export interface DeclaredEstablishmentResponse {
  readonly companyId: string;
}

/**
 * `GET /me` · `PATCH /me/profile` · `POST /me/establishment` — le compte de la personne connectée.
 *
 * `/me` renvoie **le profil et les entreprises** : le front en a besoin des deux
 * à l'amorçage (l'identité dans l'en-tête, le nombre d'entreprises pour choisir
 * entre empty state, page simple et onglets).
 *
 * Rien n'est lu du corps ni de l'URL pour savoir *qui* : l'identité vient du
 * `Principal`, donc de la base. Un `userId` accepté en paramètre serait une
 * usurpation offerte.
 */
@Controller("me")
export class MeController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  me(@CurrentUser() user: Principal): Promise<AccountView> {
    return this.queries.execute<GetMyAccountQuery, AccountView>(myAccountQuery(user));
  }

  /**
   * Met à jour le profil. Renvoie le compte relu — une commande ne produit pas de
   * modèle de lecture, mais l'appelant en a besoin juste après : on rejoue donc
   * explicitement la **query**, plutôt que de faire retourner une vue au handler
   * d'écriture.
   */
  @Patch("profile")
  @Idempotent(
    "pose le profil : rejouée, l'adresse est déjà la même (aucun appel au fournisseur d'identité), aucun champ ne change (aucun fait), et la demande marketing trouve la préférence déjà posée",
  )
  async updateProfile(
    @CurrentUser() user: Principal,
    @Body(new ZodBody(updateProfilePayloadSchema)) payload: UpdateProfilePayload,
  ): Promise<AccountView> {
    await this.commands.execute<UpdateMyProfileCommand, void>(
      new UpdateMyProfileCommand(
        user.userId,
        user.subject,
        payload.firstName,
        payload.lastName,
        payload.email,
        payload.phone,
        signupConsentOf(payload.marketingConsent, user),
      ),
    );
    return this.queries.execute<GetMyAccountQuery, AccountView>(myAccountQuery(user));
  }

  /**
   * La porte pro : profil et établissement, en un geste. Rend l'identifiant de
   * la société et rien d'autre — l'appelant relit `/me`, comme après toute
   * commande (CLAUDE.md §4). 409 si la personne a déjà un rattachement.
   */
  @Post("establishment")
  @HttpCode(HttpStatus.CREATED)
  @Idempotent(
    "rejouée, la personne est déjà rattachée à l'établissement déclaré : le verrou de rattachement refuse (409 PersonAlreadyAttachedError) avant toute écriture",
  )
  async declareEstablishment(
    @CurrentUser() user: Principal,
    @Body(new ZodBody(declareEstablishmentPayloadSchema)) payload: DeclareEstablishmentPayload,
  ): Promise<DeclaredEstablishmentResponse> {
    const companyId = await this.commands.execute<DeclareMyEstablishmentCommand, string>(
      new DeclareMyEstablishmentCommand(
        user.userId,
        payload.firstName,
        payload.lastName,
        payload.phone,
        payload.enseigne,
        signupConsentOf(payload.marketingConsent, user),
      ),
    );
    return { companyId };
  }

  /**
   * Change une ou plusieurs préférences (vue du catalogue, espace de travail) —
   * un patch, les clés absentes restent telles quelles. Renvoie le compte relu,
   * comme les autres écritures de `/me` : l'appelant garde une seule source de
   * vérité après l'écriture. 409 si l'espace désigne une société étrangère.
   */
  @Patch("nav-prefs")
  @Idempotent(
    "fusionne les préférences de navigation : rejouée, la même requête laisse les mêmes préférences, sans journal",
  )
  async updateNavPrefs(
    @CurrentUser() user: Principal,
    @Body(new ZodBody(updateNavPrefsPayloadSchema)) payload: UpdateNavPrefsPayload,
  ): Promise<AccountView> {
    await this.commands.execute<UpdateNavPreferencesCommand, void>(
      new UpdateNavPreferencesCommand(
        user.userId,
        // Les sites atteints par héritage sont des espaces de travail
        // légitimes (S6, R5) : le sélecteur peut en retenir un.
        [
          ...user.memberships.map((membership) => membership.companyId),
          ...user.reachableCompanyIds,
        ],
        toNavPreferencesPatch(payload),
      ),
    );
    return this.queries.execute<GetMyAccountQuery, AccountView>(myAccountQuery(user));
  }

  /**
   * Les méthodes de connexion actuelles.
   *
   * ⚠️ **Elle ne passe pas par `/me`**, et c'est une décision : la liste est
   * tenue par le fournisseur d'identité, donc la servir à l'amorçage mettrait un
   * appel réseau sortant sur le chemin de **toutes** les pages, pour une
   * information que seul le profil affiche (plan
   * `documentation/auth-inscription/le-profil-et-l-ouverture-de-compte-pro.md`, « Les méthodes de connexion »).
   */
  @Get("identities")
  identities(@CurrentUser() user: Principal): Promise<LoginMethodsView> {
    return this.queries.execute<ListMyLoginMethodsQuery, LoginMethodsView>(
      new ListMyLoginMethodsQuery(user.subject),
    );
  }

  /**
   * Rattache une méthode de connexion de plus au même compte, sur preuve.
   *
   * Le corps porte un `id_token` : la preuve que la même personne tient les deux
   * sessions. L'adresse du compte tiers n'est ni lue, ni comparée, ni recopiée —
   * une adresse ne rattache rien, et c'est ce qui rend impossible de s'approprier
   * un compte en écrivant son adresse quelque part (R2).
   *
   * Renvoie la liste relue, comme les autres écritures de `/me` : l'appelant
   * garde une seule source de vérité après l'écriture. Une fois par intention
   * (`Idempotency-Key`).
   */
  @Post("identities")
  @HttpCode(HttpStatus.OK)
  async linkIdentity(
    @CurrentUser() user: Principal,
    @Body(new ZodBody(linkLoginMethodPayloadSchema)) payload: LinkLoginMethodPayload,
    @IntentKey() intentKey: string,
  ): Promise<LoginMethodsView> {
    await this.commands.execute<LinkLoginMethodCommand, void>(
      new LinkLoginMethodCommand(user.userId, user.subject, payload.idToken, intentKey),
    );
    return this.queries.execute<ListMyLoginMethodsQuery, LoginMethodsView>(
      new ListMyLoginMethodsQuery(user.subject),
    );
  }

  /**
   * **Demande un lien pour changer son mot de passe.** Sans corps, 204.
   *
   * 🔴 **Le lien n'est jamais rendu** — ni ici, ni dans un log, ni ailleurs que
   * dans le courriel qui part à l'adresse du compte. Le ticket porte
   * `mark_email_as_verified` : le suivre PROUVE l'accès à la boîte, donc
   * l'afficher marquerait prouvée une adresse que personne n'a ouverte. D'où le
   * 204 — il n'y a littéralement rien à renvoyer —, et d'où le fait que cette
   * route n'emprunte PAS `IssuePasswordLinkHandler`, qui rend `{ url,
   * expiresAt }` au staff.
   *
   * Rien n'est lu du corps ni de l'URL : l'identité, l'adresse et le sujet
   * viennent tous du `Principal`, donc de la base.
   *
   * Le garde de débit est posé **sur la route** et non en global : le limiteur
   * du dépôt s'exécute avant l'authentification et ne connaît que l'IP, alors
   * que ce qu'il faut borner ici est le nombre de courriels par **compte**.
   *
   * 409 si le compte n'a pas de connexion par mot de passe (il entre par
   * Google) ; 429 au-delà du débit. Une fois par intention (`Idempotency-Key`) :
   * un double clic ne fait pas partir deux liens.
   */
  @Post("password-link")
  @AcceptedReplay(
    "OncePerIntent.run : le fait PasswordResetRequested part au journal hors transaction et l'e-mail porte un lien de mot de passe, que la boîte d'envoi rangerait en clair ; une panne entre l'envoi et la résolution de l'intention, puis un rejeu après le bail, renvoie un lien et une trace. runSealed n'y change rien (sceller avant l'envoi perd le lien, après revient à run) ; fermé par le plan lien-fabriqué-à-l'envoi",
    "même risque que les gestes à lien de mot de passe du § 7, décidé par Hugo le 2026-11-12 ; inscrit le 2026-11-12",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(PasswordLinkThrottleGuard)
  async requestPasswordLink(
    @CurrentUser() user: Principal,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RequestPasswordResetCommand, void>(
      new RequestPasswordResetCommand(user.userId, user.subject, user.email, intentKey),
    );
  }

  /**
   * Retire une méthode de connexion, **désignée par son nom de connexion**.
   *
   * 🔴 `google-oauth2`, jamais un identifiant Auth0. C'est la raison d'être de
   * cette forme d'URL : un identifiant chez un tiers dans un chemin s'écrit dans
   * tous les journaux d'accès, et c'est la panne du 2026-09-18 sous une autre
   * forme (plan cité, §9.5). L'API retrouve elle-même l'identifiant secondaire en
   * relisant les méthodes du compte ; le nom de connexion, lui, est déjà public —
   * il voyage dans chaque URL d'autorisation et dans le bundle du front.
   *
   * ⚠️ Détacher ne supprime rien chez le fournisseur : l'identité redevient un
   * compte autonome. L'écran doit le dire, pas le laisser deviner.
   */
  @Delete("identities/:provider")
  @Idempotent(
    "rejouée, la méthode n'est plus rattachée : le geste refuse (409 IdentityUnlinkRefusedError) avant tout appel au fournisseur d'identité ni fait",
  )
  async revokeIdentity(
    @CurrentUser() user: Principal,
    @Param("provider") provider: string,
  ): Promise<LoginMethodsView> {
    await this.commands.execute<RevokeLoginMethodCommand, void>(
      new RevokeLoginMethodCommand(user.userId, user.subject, provider),
    );
    return this.queries.execute<ListMyLoginMethodsQuery, LoginMethodsView>(
      new ListMyLoginMethodsQuery(user.subject),
    );
  }
}

/**
 * Ne garde que les clés présentes : Zod rend `undefined` pour une clé absente,
 * et `exactOptionalPropertyTypes` distingue les deux — un `undefined` passé au
 * dépôt n'aurait rien d'un « ne pas toucher ».
 */
function toNavPreferencesPatch(payload: UpdateNavPrefsPayload): NavPreferencesPatch {
  return {
    ...(payload.catalogueView === undefined ? {} : { catalogueView: payload.catalogueView }),
    ...(payload.workspace === undefined ? {} : { workspace: payload.workspace }),
  };
}

/**
 * La case de l'inscription, et la preuve de l'adresse — lue en base par le
 * principal, jamais dans le corps.
 */
function signupConsentOf(
  answer: SocietyConsentAnswer | undefined,
  user: Principal,
): SignupConsent | null {
  return answer === undefined ? null : { answer, addressProven: user.emailProven };
}

/**
 * La lecture de `GET /me` pour cet appelant. Le sujet des niveaux passe par
 * `featureSubjectOf`, l'unique conversion `Principal` → sujet : pour une clé
 * qui s'exempte par adresse, la garde et `/me` répondent la même chose.
 *
 * ⚠️ Pas pour une clé qui s'exempte par société (`orderPlanner`) : `/me` est
 * lu sans espace et une fois par chargement, il sert donc son niveau GLOBAL,
 * sans exemption. Le planificateur se juge dans l'espace vérifié, par
 * `GET /planner/access` et par le mur de ses routes.
 */
function myAccountQuery(user: Principal): GetMyAccountQuery {
  return new GetMyAccountQuery(user.userId, featureSubjectOf(user));
}
