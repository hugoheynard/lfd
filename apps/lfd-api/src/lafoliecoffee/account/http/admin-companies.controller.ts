import type { CompanyWarningsCountView, CustomerPortfolioView } from "@lfd/contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { StaffPermissions, StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { AcceptedReplay } from "../../../platform/shared/http/accepted-replay.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { AttachAccountHolderCommand } from "../application/commands/attach-account-holder.command.js";
import type { HolderAttached } from "../application/commands/attach-account-holder.handler.js";
import { CreateCompanyByStaffCommand } from "../application/commands/create-company-by-staff.command.js";
import type { CompanyOpened } from "../application/commands/create-company-by-staff.handler.js";
import { GetCompanyForStaffQuery } from "../application/queries/get-company-for-staff.query.js";
import { GetCustomerSheetQuery } from "../application/queries/get-customer-sheet.query.js";
import { ExportCustomersCsvQuery } from "../application/queries/export-customers-csv.query.js";
import { GetCustomerPortfolioQuery } from "../application/queries/get-customer-portfolio.query.js";
import { ListAllCompaniesQuery } from "../application/queries/list-all-companies.query.js";
import { CountCompanyWarningsQuery } from "../application/queries/count-company-warnings.query.js";
import type { CustomerSheetView } from "@lfd/contracts";
import type {
  AdminCompanyFicheView,
  AdminCompanyView,
} from "../domain/ports/admin-company.reader.js";
import { accountHolderPayloadSchema, type AccountHolderPayload } from "@lfd/contracts";
import {
  clientSearchQuerySchema,
  hasStaffPermission,
  type ClientSearchQuery,
  type ClientSearchView,
  type StaffPermission,
} from "@lfd/backoffice-contracts";
import { SearchClientsQuery } from "../application/queries/search-clients.query.js";
import { adminCompaniesListQuery, type AdminCompaniesListQueryParams } from "./payloads.js";
import { adminCreateCompanyPayloadSchema, type AdminCreateCompanyPayload } from "@lfd/contracts";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface **admin** (staff) : la **liste** des comptes clients et leur
 * **création** pour l'onglet commercial.
 *
 * `@AdminSurface` monte les trois choses ensemble : le guard client global est
 * désarmé (le staff n'a pas de token client), la porte staff est réarmée
 * (audience dédiée, ou bypass de dev), puis le périmètre est vérifié. Invariant C :
 * un seul backend B2B, deux publics, la confiance vient du JWT et de l.annuaire.
 */
@Controller("admin/companies")
@AdminSurface("b2b_companies")
export class AdminCompaniesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /**
   * La liste des comptes. Sans paramètre, les comptes supprimés en sont
   * écartés ; `?archived=only` ne rend qu'eux (le filtre « Supprimés »).
   */
  @Get()
  @AgentRead("La liste des comptes clients professionnels, supprimés à part")
  list(
    @Query(new ZodQuery(adminCompaniesListQuery)) query: AdminCompaniesListQueryParams,
  ): Promise<readonly AdminCompanyView[]> {
    return this.queries.execute<ListAllCompaniesQuery, readonly AdminCompanyView[]>(
      new ListAllCompaniesQuery(query.archived === "only" ? "archived" : "listed"),
    );
  }

  /**
   * Le nombre d'avertissements du portefeuille, pour le compteur du menu.
   *
   * Une route à part pour la même raison que `portfolio` : le menu veut un
   * entier, et le calculer à l'écran lui faisait télécharger toute la liste au
   * démarrage du back-office. Déclarée avant `:companyId`, qui la capturerait.
   */
  @Get("warnings-count")
  @AgentRead("Combien d'avertissements portent les comptes clients")
  warningsCount(): Promise<CompanyWarningsCountView> {
    return this.queries.execute<CountCompanyWarningsQuery, CompanyWarningsCountView>(
      new CountCompanyWarningsQuery(),
    );
  }

  /**
   * Les propositions de la recherche de l'en-tête : au plus six sociétés et six
   * interlocuteurs. Déclarée avant `:companyId`, qui la capturerait.
   */
  @Get("search")
  @AgentRead(
    "Des clients professionnels et leurs interlocuteurs, cherchés par nom, numéro ou e-mail",
  )
  search(
    @Query(new ZodQuery(clientSearchQuerySchema)) query: ClientSearchQuery,
  ): Promise<ClientSearchView> {
    return this.queries.execute<SearchClientsQuery, ClientSearchView>(
      new SearchClientsQuery(query.q),
    );
  }

  /**
   * Les quatre nombres du portefeuille, pour le tableau de bord.
   *
   * Une route à part plutôt qu'un calcul sur `GET /` : le tableau de bord veut
   * quatre entiers, pas la liste entière avec ses KBIS et ses avertissements.
   * Faire compter l'écran lui ferait télécharger tout le portefeuille pour
   * afficher « 84 ».
   */
  @Get("portfolio")
  @AgentRead("Combien de comptes clients sont actifs, en attente, suspendus ou nouveaux")
  portfolio(): Promise<CustomerPortfolioView> {
    return this.queries.execute<GetCustomerPortfolioQuery, CustomerPortfolioView>(
      new GetCustomerPortfolioQuery(),
    );
  }

  /**
   * Le portefeuille en CSV : identité, commandes et chiffre d'affaires, horaires
   * de livraison, KBIS, compte principal.
   *
   * ⚠️ Ce fichier porte des données personnelles : un nom et une adresse
   * électronique par société. Il part par courriel, se copie, se retrouve dans
   * des dossiers partagés. Les colonnes sont choisies en conséquence
   * (`customers-csv.ts`) — pas de téléphone, pas de rue, pas de membres.
   */
  @Get("export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="comptes-clients.csv"')
  csv(): Promise<string> {
    return this.queries.execute<ExportCustomersCsvQuery, string>(new ExportCustomersCsvQuery());
  }

  /**
   * La **fiche** d'une société : tout ce que porte la liste, plus l'obligation de
   * TVA et les adresses complètes — de quoi refléter l'état d'activation et le
   * compléter (Porte B). `404` si l'id n'existe pas (le handler lève).
   */
  /**
   * La **fiche commerciale** d'un compte : qui il est, ce qu'il pèse, ce qu'il a
   * commandé. Route distincte de la fiche staff (`GET :companyId`) : celle-ci
   * agrège des chiffres et se lit pendant un appel, celle-là décrit un dossier.
   */
  @Get(":companyId/customer-sheet")
  @AgentRead("La fiche commerciale d'un client : ce qu'il pèse et ce qu'il commande")
  customerSheet(@Param("companyId") companyId: string): Promise<CustomerSheetView> {
    return this.queries.execute<GetCustomerSheetQuery, CustomerSheetView>(
      new GetCustomerSheetQuery(companyId),
    );
  }

  /**
   * La fiche staff. Le nombre d'étapes de procédure du carnet n'y sort qu'avec
   * `delivery_procedures:read` (`droits-par-geste.md`, DG-D8).
   */
  @Get(":companyId")
  @AgentRead("Le dossier d'un client : identité, contacts, adresses et état du compte")
  getOne(
    @Param("companyId") companyId: string,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<AdminCompanyFicheView> {
    return this.queries.execute<GetCompanyForStaffQuery, AdminCompanyFicheView>(
      new GetCompanyForStaffQuery(
        companyId,
        hasStaffPermission(permissions, "delivery_procedures:read"),
      ),
    );
  }

  /**
   * Ouvre un compte client (Porte B — « le commercial provisionne »).
   *
   * La société naît `pending`. Son **détenteur** — le contact principal, qui est
   * la même personne — est rattaché dans la foulée **s'il est déjà connu** :
   * identité provisionnée et lien de mot de passe s'il est nouveau, simple
   * rattachement s'il est déjà client. Sinon le compte s'ouvre sur sa seule
   * enseigne, et le détenteur arrive par `POST :companyId/holder`.
   *
   * La réponse dit laquelle des trois issues, et si l'e-mail est parti : l'écran
   * ne peut pas le deviner, et le commercial doit pouvoir l'annoncer au client
   * qu'il a encore au téléphone.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(adminCreateCompanyPayloadSchema)) payload: AdminCreateCompanyPayload,
  ): Promise<CompanyOpened> {
    return await this.commands.execute<CreateCompanyByStaffCommand, CompanyOpened>(
      new CreateCompanyByStaffCommand(
        payload.raisonSociale,
        payload.enseigne,
        payload.formeJuridique,
        payload.siret,
        payload.siren,
        payload.vatNumber,
        payload.primaryContact ?? null,
        staffUserId,
        intentKey,
        payload.announceHolder,
      ),
    );
  }

  /**
   * Rattache le **détenteur** d'un compte ouvert sans lui.
   *
   * Route distincte de `members` : celle-ci ne se contente pas d'ouvrir un
   * accès, elle **désigne** la personne du compte — le contact principal de la
   * fiche et le détenteur de l'espace sont la même, et c'est ce que ce geste
   * pose. Ouvrir un accès à un collègue reste `POST :companyId/members`.
   *
   * `409` si un détenteur est déjà là : en changer est une autre décision.
   */
  @Post(":companyId/holder")
  @AcceptedReplay(
    "OncePerIntent.run : son e-mail porte un lien de mot de passe, que la boîte d'envoi rangerait en clair ; une panne entre l'écriture et la résolution de l'intention, puis un rejeu après le bail, refait le rattachement et renvoie un lien",
    "décidé par Hugo le 2026-11-12",
  )
  @HttpCode(HttpStatus.CREATED)
  attachHolder(
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Param("companyId") companyId: string,
    @Body(new ZodBody(accountHolderPayloadSchema)) payload: AccountHolderPayload,
  ): Promise<HolderAttached> {
    return this.commands.execute<AttachAccountHolderCommand, HolderAttached>(
      new AttachAccountHolderCommand(companyId, payload, staffUserId, intentKey),
    );
  }
}
