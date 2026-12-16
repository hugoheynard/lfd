import {
  type HandoverQueueView,
  type OrderHandoverView,
  type ReceiveTransferPayload,
  receiveTransferPayloadSchema,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { ConfirmHandoverCommand } from "../application/commands/confirm-handover.command.js";
import { ConfirmManualHandoverCommand } from "../application/commands/confirm-manual-handover.command.js";
import { ReceiveTransferAtCounterCommand } from "../application/commands/receive-transfer-at-counter.command.js";
import { ReceiveTransferByIdAtCounterCommand } from "../application/commands/receive-transfer-by-id-at-counter.command.js";
import { ZodBody, ZodQuery } from "../../platform/shared/http/zod-body.pipe.js";
import { GetHandoverByOrderQuery } from "../application/queries/get-handover-by-order.query.js";
import { GetHandoverQueueQuery } from "../application/queries/get-handover-queue.query.js";
import { GetHandoverQuery } from "../application/queries/get-handover.query.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { dayFilter } from "../../platform/shared/http/query-filters.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * Le chemin de cette surface. Le QR d'un client n'encode pas ce chemin mais la
 * route `/retrait/:token` du back-office, qui ne bouge jamais : seul ce chemin
 * d'API peut changer, et l'écran se redéploie avec lui.
 */
const HANDOVER_ROUTES = ["admin/handover"];

const queueFilters = z.strictObject({ jour: dayFilter });

/**
 * Le **retrait** — la surface que le QR d'un client ouvre, et son chemin de
 * secours.
 *
 * Le parcours physique : le client présente son écran, le staff scanne avec
 * l'appareil photo natif de son téléphone, l'URL ouvre l'app admin, il vérifie
 * le sac et confirme. Aucun lecteur de code-barres, aucune app à installer —
 * un QR qui encode une URL est déjà scannable par tous les téléphones du monde.
 *
 * 🔴 **Cette surface a déjà déménagé deux fois** : du commerce vers le fournil le
 * 2026-09-07, puis du fournil vers son propre contexte le 2026-09-10. C'est au labo qu'on retire — le client s'y présente, le coursier
 * y charge —, et le fournil enregistre maintenant le retrait chez lui. Le
 * commerce l'apprend par un fait et en tire `fulfilled`.
 *
 * ⚠️ **Le QR déjà parti dans les courriels continue de fonctionner.** Il encode
 * `{admin}/retrait/{token}`, c'est-à-dire une route du **front**, qui ne bouge
 * pas : seul le chemin d'API qu'elle appelle a changé. Déplacer la route front
 * aurait cassé chaque code déjà envoyé à un client.
 *
 * **Les DEUX acheminements passent par ici**, retrait comme livraison : en
 * coursier, le destinataire montre le code de son courriel et c'est le coursier
 * qui scanne, avec sa session staff. Même jeton, même porte, même geste — ce qui
 * reste ferme, c'est qu'il faut être deux.
 *
 * **Porte staff**, comme les autres surfaces `/admin/*`. C'est essentiel ici et
 * pas seulement conventionnel — c'est cette porte qui fait du scan une preuve.
 * Sans elle, quiconque a vu un QR par-dessus une épaule pourrait attester son
 * propre retrait.
 *
 * `handover_counter` depuis le 2026-10-01 (`documentation/livraisons/droits/plan-droits-par-geste.md`, 5.1) : il
 * était sous `b2b_orders`, qui ouvrait aussi la passation. La bascule l'a
 * donné, au même niveau, à chaque rôle qui tenait `b2b_orders` — le commercial
 * qui remet le sac le garde ; qui le perd se règle à l'écran.
 */
@Controller(HANDOVER_ROUTES)
@AdminSurface("handover_counter")
export class HandoverController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /**
   * **La file du comptoir** pour un jour de service.
   *
   * Déclarée **avant** `:token`, et ce n'est pas cosmétique : `file` est un
   * segment unique, donc `@Get(":token")` l'avalerait et chercherait un jeton
   * nommé « file ». L'ordre de déclaration est ce qui décide chez Nest.
   *
   * Le jour est **obligatoire** et arrive du client. Le serveur ne le déduit pas
   * de son horloge : un comptoir ouvert à cheval sur minuit, ou un écran laissé
   * ouvert toute la nuit, montreraient alors la mauvaise journée sans que
   * personne comprenne pourquoi.
   *
   * 🔴 Les retraits seuls : aucune livraison ni tournée ne sort par ce droit
   * (périmètre `counter`). La journée entière est à la Supervision.
   */
  @Get("file")
  @AgentRead("La file du comptoir : les commandes à remettre au retrait un jour de service")
  async queue(
    @Query(new ZodQuery(queueFilters)) filters: z.infer<typeof queueFilters>,
  ): Promise<HandoverQueueView> {
    return this.queries.execute<GetHandoverQueueQuery, HandoverQueueView>(
      new GetHandoverQueueQuery(filters.jour, "counter"),
    );
  }

  /**
   * **Le retrait SAISI À LA MAIN**, par le numéro de commande. Sans corps.
   *
   * Déclarée **avant** `:token` : deux segments, donc `:token` ne l'avalerait
   * pas — mais l'ordre rend l'intention lisible sans avoir à y réfléchir.
   */
  @Idempotent(
    "le rejeu sur un retrait déjà attesté rend l'attestation et la réannonce telle qu'elle est (réparation voulue d'un commerce en arrière, Hugo, 2026-11-12) ; aucune seconde attestation",
  )
  @Post("manual/:reference")
  async confirmManually(
    @Param("reference") reference: string,
    @StaffUserId() staffUserId: string,
  ): Promise<OrderHandoverView> {
    return this.commands.execute<ConfirmManualHandoverCommand, OrderHandoverView>(
      new ConfirmManualHandoverCommand(reference, staffUserId),
    );
  }

  /**
   * **« Réceptionner »** le transfert interne qui porte cette commande (lot
   * T2, Q-T6) — 204. Motif obligatoire quand il n'est parti dans aucune tournée.
   */
  @Post("orders/:orderId/transfer-reception")
  @Idempotent(
    "transition : rejouée sur un transfert reçu, l'agrégat refuse (409 TransferAlreadyReceivedError) avant toute écriture ni tout fait",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async receiveTransfer(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(receiveTransferPayloadSchema)) payload: ReceiveTransferPayload,
  ): Promise<void> {
    await this.commands.execute<ReceiveTransferAtCounterCommand, void>(
      new ReceiveTransferAtCounterCommand(orderId, staffUserId, payload.reason),
    );
  }

  /**
   * **« Réceptionner »** un transfert par lui-même (R3c, R3e) — 204. Le seul
   * chemin d'un transfert de réassort seul, qu'aucune commande ne désigne.
   */
  @Post("transfers/:transferId/reception")
  @Idempotent(
    "transition : rejouée sur un transfert reçu, l'agrégat refuse (409 TransferAlreadyReceivedError) avant toute écriture ni tout fait",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async receiveTransferById(
    @Param("transferId") transferId: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(receiveTransferPayloadSchema)) payload: ReceiveTransferPayload,
  ): Promise<void> {
    await this.commands.execute<ReceiveTransferByIdAtCounterCommand, void>(
      new ReceiveTransferByIdAtCounterCommand(transferId, staffUserId, payload.reason),
    );
  }

  /**
   * **Ce qu'il y a dans le sac d'une commande de la file** — mêmes octets que
   * l'écran du scan, atteints par l'identifiant que la file vient de rendre.
   *
   * Déclarée **avant** `:token` : deux segments, donc `:token` ne l'avalerait
   * pas — mais l'ordre rend l'intention lisible sans y réfléchir.
   *
   * 🔴 Elle existe pour que le rail cesse d'appeler `admin/orders/:id`, qui rend
   * l'`OrderView` du client — prix, TVA, totaux, trace de négociation — sur un
   * poste où quelqu'un attend en face.
   */
  @Get("order/:id")
  @AgentRead("Le contenu d'une commande à remettre, cherchée par son identifiant")
  async byOrder(@Param("id") orderId: string): Promise<OrderHandoverView> {
    return this.queries.execute<GetHandoverByOrderQuery, OrderHandoverView>(
      new GetHandoverByOrderQuery(orderId),
    );
  }

  /** Ce qu'il y a derrière ce QR — avant de confirmer quoi que ce soit. */
  @Get(":token")
  @AgentRead("Le contenu d'une commande à remettre, cherchée par le jeton de son QR")
  async one(@Param("token") token: string): Promise<OrderHandoverView> {
    return this.queries.execute<GetHandoverQuery, OrderHandoverView>(new GetHandoverQuery(token));
  }

  /**
   * Atteste le retrait de la commande, sans corps. Rend l'attestation obtenue (qui, quand) plutôt qu'un
   * corps vide : au comptoir, la confirmation doit s'afficher dans la seconde,
   * sans second aller-retour.
   */
  @Idempotent(
    "le rejeu sur un retrait déjà attesté rend l'attestation et la réannonce telle qu'elle est (réparation voulue d'un commerce en arrière, Hugo, 2026-11-12) ; aucune seconde attestation",
  )
  @Post(":token")
  async confirm(
    @Param("token") token: string,
    @StaffUserId() staffUserId: string,
  ): Promise<OrderHandoverView> {
    return this.commands.execute<ConfirmHandoverCommand, OrderHandoverView>(
      new ConfirmHandoverCommand(token, staffUserId),
    );
  }
}
