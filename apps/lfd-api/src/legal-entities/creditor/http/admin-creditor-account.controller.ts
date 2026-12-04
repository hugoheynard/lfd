import { Body, Controller, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import {
  assignCreditorIdentifierPayloadSchema,
  type AssignCreditorIdentifierPayload,
  setCreditorAccountPayloadSchema,
  type SetCreditorAccountPayload,
} from "@lfd/contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import {
  AssignCreditorIdentifierCommand,
  SetCreditorAccountCommand,
} from "../application/commands/creditor-commands.js";

/**
 * **Ce qui décide d'où l'argent arrive** — l'ICS et le compte créancier.
 *
 * Chacun a sa route plutôt qu'un champ de la correction : ranger un geste
 * sans retour parmi des champs qui se corrigent tous les jours est la
 * meilleure façon de le faire poser par mégarde. C'est la surface qu'on relit
 * quand quelque chose a été détourné.
 *
 * Même adresse de base et même ressource que les autres écrans de l'entité
 * (`b2b_accounting`, `plan-legal-entities.md`, § 3) ; la confirmation aux
 * quatre yeux a son contrôleur, `AdminCreditorAccountReviewController`.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminCreditorAccountController {
  constructor(private readonly commands: CommandBus) {}

  /**
   * Attribue l'ICS. **Irréversible** — l'agrégat refuse d'en poser un second, et
   * répond 409 en nommant celui qui est déjà en place.
   */
  @Put(":id/creditor-identifier")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "une seule fois : rejoué, le même ICS est accepté sans écrire ni journaliser ; un autre est refusé (409)",
  )
  async assignIcs(
    @Param("id") id: string,
    @Body(new ZodBody(assignCreditorIdentifierPayloadSchema))
    payload: AssignCreditorIdentifierPayload,
  ): Promise<void> {
    await this.commands.execute(new AssignCreditorIdentifierCommand(id, payload.ics));
  }

  /**
   * Enregistre le compte où l'argent arrive.
   *
   * L'IBAN monte ici en clair et ne redescend par aucune route :
   * `LegalEntityView` n'en porte que quatre caractères. Le **BIC** monte par la
   * même route et redescend en entier : il désigne une banque, pas un compte.
   *
   * Ce n'est pas la seule route qui reçoit un IBAN :
   * `PUT /admin/companies/:companyId/bank-account` reçoit celui d'un CLIENT. Les deux
   * sont scellés en base (vérifié le 2026-12-02).
   *
   * Les deux sont exigés **ensemble**, parce qu'ils se lisent sur le même RIB.
   *
   * 🔴 **Aux quatre yeux dès qu'un compte est confirmé** (plan
   * `le-paiement-par-virement.md`, T0) : la première saisie est
   * prise tout de suite, chaque modification suivante devient une proposition
   * qu'un autre membre confirme (`AdminCreditorAccountReviewController`).
   * 204 dans les deux cas — la fiche relue dit si la saisie attend, et
   * l'appelant n'a rien d'autre à apprendre de la réponse.
   */
  @Put(":id/creditor-account")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose un RIB : rejoué, le même compte est trouvé déjà en place ou déjà proposé, et rien n'est proposé, écrit ni journalisé — la proposition en attente garde son identifiant",
  )
  async setAccount(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Body(new ZodBody(setCreditorAccountPayloadSchema)) payload: SetCreditorAccountPayload,
  ): Promise<void> {
    await this.commands.execute(new SetCreditorAccountCommand(id, payload, staffUserId));
  }
}
