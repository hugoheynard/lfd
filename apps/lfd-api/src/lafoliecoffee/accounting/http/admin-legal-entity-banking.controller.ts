import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import {
  setMandateDefaultsPayloadSchema,
  type SetMandateDefaultsPayload,
  setMandateSchemePayloadSchema,
  type MandateSchemeUsageView,
  type SetMandateSchemePayload,
  setPreNotificationPayloadSchema,
  setAutoCollectionPayloadSchema,
  setCollectionProcedurePayloadSchema,
  setCollectionSchedulePayloadSchema,
  setBankCollectionLimitsPayloadSchema,
  type SetBankCollectionLimitsPayload,
  type SetAutoCollectionPayload,
  type SetCollectionProcedurePayload,
  type SetCollectionSchedulePayload,
  type SetPreNotificationPayload,
} from "@lfd/contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import {
  SetMandateDefaultsCommand,
  SetAutoCollectionCommand,
  SetCollectionProcedureCommand,
  SetCollectionScheduleCommand,
  SetBankCollectionLimitsCommand,
  SetPreNotificationCommand,
} from "../application/commands/legal-entity-commands.js";
import { SetMandateSchemeCommand } from "../application/commands/set-mandate-scheme.command.js";
import { GetMandateSchemeUsageQuery } from "../application/queries/get-mandate-scheme-usage.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les réglages du prélèvement** de l'entité — réglages de mandat, schéma,
 * pré-notification, calendrier, plafonds de la banque, automatisme.
 *
 * Ce sont les réglages d'un métier, l'application, sous leur propre version
 * (`plan-legal-entities.md`, § 2.3) ; l'ICS et le compte créancier, eux, sont
 * à la société (`legal-entities`), sous la même adresse de base.
 *
 * ⚠️ Même ressource de permission que le registre (`b2b_accounting`) : la
 * distinction fine est déjà faite entre `b2b_accounting` et `b2b_payments`, et
 * redécouper à l'intérieur donnerait l'illusion d'un mur là où il n'y en a pas.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminLegalEntityBankingController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Ce que les mandats de cette entité diront du contrat — zones 20 et 12.
   *
   * 🔴 Sur l'ENTITÉ et non sur le compte d'un client : ils décrivent ce que
   * nous vendons, pas ce que tel client a acheté. La même phrase et le même
   * régime partent sur tous les mandats qu'elle émet — les ressaisir par dossier
   * ferait circuler deux formulations chez des clients voisins, qui se parlent.
   *
   * ⚠️ Aucun gel après le premier mandat, contrairement au titulaire du compte :
   * ces deux-là sont indicatifs, et un mandat déjà signé garde les siens,
   * imprimés sur son papier. Geler ici empêcherait de corriger une faute de
   * frappe pour tous les mandats à venir, sans rien protéger.
   */
  @Put(":id/mandate-defaults")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose des valeurs : rejouée, la même description ne réimprime aucun brouillon ; l'entité est réécrite à l'identique, sans fait",
  )
  async setMandateDefaults(
    @Param("id") id: string,
    @Body(new ZodBody(setMandateDefaultsPayloadSchema)) payload: SetMandateDefaultsPayload,
  ): Promise<void> {
    await this.commands.execute(new SetMandateDefaultsCommand(id, payload));
  }

  /**
   * Le schéma des mandats que l'entité frappera désormais — CORE ou
   * interentreprises.
   *
   * 🔴 Sa propre route, et pas un champ de `mandate-defaults` : ce payload-là a
   * des défauts, et un écran chargé avant la bascule rebasculerait le régime de
   * prélèvement sans que personne l'ait décidé (plan
   * `documentation/comptabilite/mandat/mandat-deux-schemas.md`). Si le schéma change,
   * les brouillons de l'entité deviennent caducs ; les actifs gardent le leur.
   */
  @Put(":id/mandate-scheme")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose une valeur : rejoué, le même schéma est trouvé égal et rien n'est écrit, journalisé ni rendu caduc",
  )
  async setMandateScheme(
    @Param("id") id: string,
    @Body(new ZodBody(setMandateSchemePayloadSchema)) payload: SetMandateSchemePayload,
  ): Promise<void> {
    await this.commands.execute<SetMandateSchemeCommand, void>(
      new SetMandateSchemeCommand(id, payload.scheme),
    );
  }

  /**
   * Ce qu'une bascule laisserait derrière elle : le schéma courant, les actifs
   * par schéma, les brouillons. Lu par le dialogue de confirmation, AVANT le
   * `PUT` — sur la même surface, parce que c'est la même décision.
   */
  @Get(":id/mandate-scheme")
  @AgentRead("Les mandats qu'un changement de schéma de prélèvement laisserait derrière lui")
  mandateSchemeUsage(@Param("id") id: string): Promise<MandateSchemeUsageView> {
    return this.queries.execute<GetMandateSchemeUsageQuery, MandateSchemeUsageView>(
      new GetMandateSchemeUsageQuery(id),
    );
  }

  /**
   * Le délai annoncé au débiteur entre l'avis et le débit. Il se **négocie avec
   * la banque** : c'est une saisie, pas un réglage technique, et deux entités
   * peuvent ne pas avoir le même.
   */
  @Put(":id/pre-notification")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose une valeur : rejoué, le même délai est trouvé égal et rien n'est écrit ni journalisé",
  )
  async setPreNotification(
    @Param("id") id: string,
    @Body(new ZodBody(setPreNotificationPayloadSchema)) payload: SetPreNotificationPayload,
  ): Promise<void> {
    await this.commands.execute(new SetPreNotificationCommand(id, payload.days));
  }

  /**
   * Le calendrier de prélèvement : délai de constitution, échéance N jours
   * après la clôture, date limite de dépôt. Répond **409** si N est plus court
   * que le délai de pré-notification — le message nomme les deux valeurs et la
   * clause contractuelle qui permettrait de réduire le délai (plan
   * `prelevement-automatique.md`, PA1).
   */
  @Put(":id/collection-schedule")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose des valeurs : rejouée, le même calendrier est trouvé égal (equals) et rien n'est écrit ni journalisé",
  )
  async setCollectionSchedule(
    @Param("id") id: string,
    @Body(new ZodBody(setCollectionSchedulePayloadSchema)) payload: SetCollectionSchedulePayload,
  ): Promise<void> {
    await this.commands.execute(new SetCollectionScheduleCommand(id, payload));
  }

  /**
   * Les plafonds de la convention d'émission pour un schéma — unitaire, par
   * remise, mensuel (plan `plan-plafonds-de-la-banque.md`, PL1). Répond 400 à
   * un montant nul, négatif ou non entier ; `null` = non renseigné. Aucun
   * plafond ne bloque un dépôt : ils avertissent à la lecture (PL2).
   */
  @Put(":id/bank-collection-limits")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose des valeurs : rejoués, les mêmes plafonds sont trouvés égaux (equals) et rien n'est écrit ni journalisé",
  )
  async setBankCollectionLimits(
    @Param("id") id: string,
    @Body(new ZodBody(setBankCollectionLimitsPayloadSchema))
    payload: SetBankCollectionLimitsPayload,
  ): Promise<void> {
    await this.commands.execute(new SetBankCollectionLimitsCommand(id, payload));
  }

  /**
   * Active ou désactive la constitution automatique. Sa propre route, et pas
   * un champ du calendrier : c'est le geste qui fera partir des lots et des
   * avis sans clic, et il se journalise à part.
   */
  @Put(":id/auto-collection")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose un état : rejoué, le même réglage est trouvé égal et rien n'est écrit ni journalisé",
  )
  async setAutoCollection(
    @Param("id") id: string,
    @Body(new ZodBody(setAutoCollectionPayloadSchema)) payload: SetAutoCollectionPayload,
  ): Promise<void> {
    await this.commands.execute(new SetAutoCollectionCommand(id, payload.enabled));
  }

  /**
   * La procédure de prélèvement, complète ou simplifiée. 409 tant qu'un fichier
   * téléchargé attend qu'on dise s'il est parti ; la phrase le nomme.
   */
  @Put(":id/collection-procedure")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose un état : rejoué, la même procédure est trouvée égale et rien n'est écrit ni journalisé",
  )
  async setCollectionProcedure(
    @Param("id") id: string,
    @Body(new ZodBody(setCollectionProcedurePayloadSchema)) payload: SetCollectionProcedurePayload,
  ): Promise<void> {
    await this.commands.execute(new SetCollectionProcedureCommand(id, payload.mode));
  }
}
