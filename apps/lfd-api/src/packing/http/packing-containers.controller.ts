import {
  type MovePackingPieces,
  type OpenedPackingContainer,
  type OpenPackingContainer,
  type TransferPackingPieces,
  movePackingPiecesSchema,
  openPackingContainerSchema,
  transferPackingPiecesSchema,
} from "@lfd/contracts";
import {
  type DeliveryBinFreeHalvesView,
  type DeliveryPackingProposalView,
  type PackingBagLabelsView,
} from "@lfd/backoffice-contracts";
import { contentDispositionInline, sanitiseFileName } from "@lfd/storage";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";
import { z } from "zod";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { ZodBody, ZodQuery } from "../../platform/shared/http/zod-body.pipe.js";
import { ApplyPackingProposalCommand } from "../application/containers/apply-packing-proposal.command.js";
import { GetShareableHalvesQuery } from "../application/containers/get-shareable-halves.query.js";
import { GetBagLabelsQuery } from "../application/containers/get-bag-labels.query.js";
import type { BagLabelsFile } from "../application/containers/get-bag-labels-pdf.handler.js";
import { GetBagLabelsPdfQuery } from "../application/containers/get-bag-labels-pdf.query.js";
import { AllocateToContainerCommand } from "../application/containers/allocate-to-container.command.js";
import { GetPackingProposalQuery } from "../application/containers/get-packing-proposal.query.js";
import { MoveBetweenContainersCommand } from "../application/containers/move-between-containers.command.js";
import { OpenPackingContainerCommand } from "../application/containers/open-packing-container.command.js";
import { VoidPackingContainerCommand } from "../application/containers/void-packing-container.command.js";
import { WithdrawFromContainerCommand } from "../application/containers/withdraw-from-container.command.js";
import { packingDayOf as dayOf } from "./packing-day-path.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../platform/shared/http/intent-key.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/** `?sacs=c1,c2` — les sacs à imprimer, validés dans leur FORME ; absent : tous. */
const bagLabelsQuerySchema = z.object({ sacs: z.string().optional() });
type BagLabelsQueryString = z.infer<typeof bagLabelsQuerySchema>;

/** Le code de retour d'un geste qui n'a rien à rendre — le client relit le poste. */
const NO_CONTENT = 204;

/**
 * **La colonne Contenants du poste de colisage** (K2b,
 * `colisage/colisage.md` §5–§5.1) : créer un bac ou un sac,
 * y glisser une quantité d'une ligne, l'en ressortir, la déplacer vers un autre, annuler un contenant,
 * proposer un colisage et l'appliquer, lister les moitiés partageables, lire
 * les étiquettes des sacs.
 *
 * Sous `production_packing` : le droit de qui tient le poste — `write` pour
 * les gestes, `read` pour la proposition. Aucun droit neuf, aucun rôle touché.
 *
 * Le poste se RELIT par `GET admin/packing/:date/board` : ces routes ne
 * rendent rien d'autre qu'un identifiant de contenant.
 *
 * Glisser, retirer et déplacer sont des DELTAS : chacun lit la clé
 * d'intention de l'écran (`Idempotency-Key`, obligatoire), et un double clic
 * ne bouge les pièces qu'une fois.
 *
 * Il n'injecte que des bus — `lint:controller-buses`.
 */
@Controller("admin/packing/:date/orders/:orderId")
@AdminSurface("production_packing")
export class PackingContainersController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Un contenant de plus : un sac, un bac neuf, ou l'autre moitié d'un bac
   * partagé. Un ajout : la clé d'intention de l'écran (obligatoire) fait
   * qu'un double clic n'en ouvre qu'un.
   */
  @Post("containers")
  async open(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
    @Body(new ZodBody(openPackingContainerSchema)) body: OpenPackingContainer,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<OpenedPackingContainer> {
    const containerId = await this.commands.execute<OpenPackingContainerCommand, string>(
      new OpenPackingContainerCommand(dayOf(date), orderId, body, staffUserId, intentKey),
    );
    return { containerId };
  }

  /**
   * **Glisser** une quantité d'une ligne dans un contenant. Deux gestes
   * VOULUS font deux fois la quantité, comme deux poignées de croissants ; un
   * double clic (même clé d'intention) n'en fait qu'un.
   */
  @Post("containers/:containerId/lines/:sku")
  @HttpCode(NO_CONTENT)
  async allocate(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
    @Param("containerId") containerId: string,
    @Param("sku") sku: string,
    @Body(new ZodBody(movePackingPiecesSchema)) body: MovePackingPieces,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<AllocateToContainerCommand, void>(
      new AllocateToContainerCommand(
        dayOf(date),
        orderId,
        containerId,
        sku,
        body.quantity,
        staffUserId,
        intentKey,
      ),
    );
  }

  /** **Retirer** une quantité d'une ligne d'un contenant, tant que la commande est ouverte. */
  @Post("containers/:containerId/lines/:sku/withdrawal")
  @HttpCode(NO_CONTENT)
  async withdraw(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
    @Param("containerId") containerId: string,
    @Param("sku") sku: string,
    @Body(new ZodBody(movePackingPiecesSchema)) body: MovePackingPieces,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<WithdrawFromContainerCommand, void>(
      new WithdrawFromContainerCommand(
        dayOf(date),
        orderId,
        containerId,
        sku,
        body.quantity,
        staffUserId,
        intentKey,
      ),
    );
  }

  /**
   * **Déplacer** une quantité d'une ligne vers un autre contenant de la même
   * commande, en un seul geste : la réserve ne bouge pas.
   */
  @Post("containers/:containerId/lines/:sku/transfer")
  @HttpCode(NO_CONTENT)
  async transfer(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
    @Param("containerId") containerId: string,
    @Param("sku") sku: string,
    @Body(new ZodBody(transferPackingPiecesSchema)) body: TransferPackingPieces,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<MoveBetweenContainersCommand, void>(
      new MoveBetweenContainersCommand(
        dayOf(date),
        orderId,
        containerId,
        body.toContainerId,
        sku,
        body.quantity,
        staffUserId,
        intentKey,
      ),
    );
  }

  /** **Annuler** un contenant — un bac s'annule d'abord chez la livraison. */
  @Post("containers/:containerId/void")
  @Idempotent(
    "annule un contenant : rejouée, il n'est plus vivant et l'agrégat refuse avant d'annuler le bac ni de rendre le stock",
  )
  @HttpCode(NO_CONTENT)
  async void(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
    @Param("containerId") containerId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<VoidPackingContainerCommand, void>(
      new VoidPackingContainerCommand(dayOf(date), orderId, containerId, staffUserId),
    );
  }

  /** **« Proposer »** — la proposition de la livraison ; une lecture. */
  @Get("proposal")
  @AgentRead("La répartition en bacs proposée pour une commande")
  async proposal(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
  ): Promise<DeliveryPackingProposalView> {
    dayOf(date);
    return this.queries.execute<GetPackingProposalQuery, DeliveryPackingProposalView>(
      new GetPackingProposalQuery(orderId),
    );
  }

  /**
   * **Appliquer « Proposer »** d'un coup : les bacs proposés naissent chez la
   * livraison et se remplissent bac par bac, de ce qui est sorti du four, dans
   * une seule transaction. Refusé sur une commande qui a déjà des contenants.
   */
  @Post("proposal/apply")
  @Idempotent(
    "rejouée, la fiche porte déjà les bacs de la proposition et l'agrégat refuse (409 ProposalOverContainersError) avant de déclarer un bac ni de tirer un identifiant",
  )
  @HttpCode(NO_CONTENT)
  async applyProposal(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ApplyPackingProposalCommand, void>(
      new ApplyPackingProposalCommand(dayOf(date), orderId, staffUserId),
    );
  }

  /** Les moitiés libres des arrêts voisins, à partager — une lecture. */
  @Get("shareable-halves")
  @AgentRead("Les demi-bacs libres des arrêts voisins, à partager avec une commande")
  async shareableHalves(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
  ): Promise<DeliveryBinFreeHalvesView> {
    dayOf(date);
    return this.queries.execute<GetShareableHalvesQuery, DeliveryBinFreeHalvesView>(
      new GetShareableHalvesQuery(orderId),
    );
  }

  /** Les étiquettes des sacs de la commande, à imprimer — une lecture. */
  @Get("bag-labels")
  @AgentRead("Les étiquettes des sacs d'une commande")
  async bagLabels(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
  ): Promise<PackingBagLabelsView> {
    return this.queries.execute<GetBagLabelsQuery, PackingBagLabelsView>(
      new GetBagLabelsQuery(dayOf(date), orderId),
    );
  }

  /**
   * **Les étiquettes des sacs, en PDF A6** (2026-10-25) — une par feuille,
   * toutes ou celles de `?sacs=`. Servi en ligne : le navigateur l'ouvre et
   * l'imprime. Une lecture, sous le même droit que les données.
   */
  @Get("bag-labels.pdf")
  async bagLabelsPdf(
    @Param("date") date: string,
    @Param("orderId") orderId: string,
    @Query(new ZodQuery(bagLabelsQuerySchema)) query: BagLabelsQueryString,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const containerIds = (query.sacs ?? "").split(",").filter((id) => id !== "");
    const pdf = await this.queries.execute<GetBagLabelsPdfQuery, BagLabelsFile>(
      new GetBagLabelsPdfQuery(dayOf(date), orderId, containerIds),
    );
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionInline(sanitiseFileName(pdf.fileName, "etiquettes-sacs.pdf")),
    );
    return new StreamableFile(pdf.bytes);
  }
}
