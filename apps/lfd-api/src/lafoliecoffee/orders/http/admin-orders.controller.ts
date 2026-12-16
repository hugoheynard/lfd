import { QuoteOrderQuery } from "../application/queries/quote-order.handler.js";
import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import {
  type AdminOrdersPage,
  type AdminOrdersQuery,
  adminOrdersQuerySchema,
  type AdminPlaceOrderPayload,
  adminPlaceOrderPayloadSchema,
  type AdminPlacedOrderResponse,
  type AdminOrderView,
  type AdminCancelOrderPayload,
  adminCancelOrderPayloadSchema,
  orderQuotePayloadSchema,
  type OrderQuotePayload,
  type OrderQuoteView,
} from "@lfd/contracts";
import {
  type OrderHandoverProofResponse,
  type ActivityEventView,
  DELIVERY_PROOF_PERMISSION,
  hasStaffPermission,
  type StaffPermission,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UnauthorizedException,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import type { Response } from "express";

import type { AuthenticatedStaffRequest } from "../../../platform/auth/staff-principal.js";
import { StaffPermissions, StaffUserId } from "../../../platform/auth/staff.decorator.js";
import {
  mayExceedItemLimits,
  mayReadItemLimitOverrides,
} from "./item-limit-override-permissions.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import {
  PlaceOrderForCustomerCommand,
  type PlaceOrderForCustomerResult,
} from "../application/commands/place-order-for-customer.command.js";
import { SendHandoverReminderCommand } from "../application/commands/send-handover-reminder.command.js";
import { WarnCustomerOfDelayCommand } from "../application/commands/warn-customer-of-delay.command.js";
import { CancelOrderCommand } from "../cancellation/application/commands/cancel-order.command.js";
import { GetAdminOrderSheetPdfQuery } from "../application/queries/get-admin-order-sheet-pdf.query.js";
import type { OrderSheetPdf } from "../application/services/order-sheet-archive.service.js";
import { GetAdminOrderQuery } from "../application/queries/get-admin-order.query.js";
import { GetAdminOrderHistoryQuery } from "../application/queries/get-admin-order-history.query.js";
import { ListAdminOrdersQuery } from "../application/queries/list-admin-orders.query.js";
import { GetOrderHandoverProofImageQuery } from "../application/queries/get-order-handover-proof-image.query.js";
import { GetOrderHandoverProofQuery } from "../application/queries/get-order-handover-proof.query.js";
import type { StoredDocument } from "../../../platform/storage/document-store.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Les commandes **vues du staff** — et, depuis la saisie assistée, prises par
 * lui.
 *
 * Surface staff murée par `@AdminSurface` : identité vérifiée, puis périmètre.
 * L'action se déduit du verbe — `GET` demande `orders:read`, le `POST` demande
 * `orders:write`.
 *
 * **Une mutation d'une commande existante ici : l'annuler** (depuis le
 * 2026-10-12, doc `documentation/commandes/annulation/annulation-par-le-staff.md`, C3),
 * tant que le fournil ne l'a pas inscrite, sous son droit à part
 * (`b2b_cancel_order:write`). La MODIFIER se fait depuis le 2026-10-23 par
 * une route à part (`AdminOrderRevisionsController`, voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification »), qui garde la composition remplacée
 * dans l'historique des révisions.
 */
@Controller("admin/orders")
// `b2b_orders` pour lire les commandes, le bon, la traçabilité et le rappel ;
// passer une commande et son devis exigent `b2b_place_order:write`
// (2026-10-01, `documentation/livraisons/droits/plan-droits-par-geste.md`, 5.1 bis).
@AdminSurface("b2b_orders")
export class AdminOrdersController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /**
   * **Ce que la commande coûterait**, avant de la passer.
   *
   * Le panier affichait le tarif du catalogue pendant que `POST` facturait le
   * prix résolu. Cette route rend le prix que la validation appliquera, calculé
   * par la MÊME résolution — pas par une seconde arithmétique qui aurait fini
   * par diverger d'un centime, devant le client.
   *
   * Un `POST` bien qu'elle ne mute rien : le contenu du panier ne tient pas dans
   * une chaîne de requête, et le mettre en `GET` le ferait traîner dans les
   * journaux d'accès.
   */
  /**
   * **« Rappel au client »** — la commande prête l'attend, il n'est pas venu
   * (Supervision, 2026-10-25).
   *
   * `POST` parce qu'il part un message — un geste, pas une lecture. Une fois
   * par commande, passé le délai réglé après la fin du créneau (cf.
   * `SendHandoverReminderHandler`). Il vit sur les commandes et non sur le
   * retrait : c'est le commerce qui possède le destinataire, le bon et le
   * gabarit.
   *
   * Rend `204` : la trace se relit (`GET admin/supervision/customer-nudges`).
   * Un refus — déjà envoyé, trop tôt, pas prête — est un `409` qui porte sa phrase.
   */
  @Post(":id/pickup-reminder")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "par sa propre clé : une fois par commande, tenu par l'agrégat sous verrou (409 au rejeu, rien d'écrit ni de demandé) ; le courriel porte la clé order.pickup-reminder:<commande>",
  )
  async remindHandover(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<SendHandoverReminderCommand, void>(
      new SendHandoverReminderCommand(id, staffUserId),
    );
  }

  /**
   * **« Avertir le client »** — « Votre commande prend du retard » : la fin du
   * créneau de retrait est passée, la commande n'est pas prête (Supervision,
   * 2026-10-25). Même droit que le rappel ; mêmes règles, son propre délai.
   *
   * `204` ; un refus — déjà averti, trop tôt, déjà prête — est un `409` qui
   * porte sa phrase.
   */
  @Post(":id/delay-warning")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "par sa propre clé : une fois par commande, tenu par l'agrégat sous verrou (409 au rejeu, rien d'écrit ni de demandé) ; le courriel porte la clé order.delay-warning:<commande>",
  )
  async warnOfDelay(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<WarnCustomerOfDelayCommand, void>(
      new WarnCustomerOfDelayCommand(id, staffUserId),
    );
  }

  /**
   * **Annuler la commande** (doc `documentation/commandes/annulation/annulation-par-le-staff.md`,
   * C3.8). Corps `{ reason }` — le motif, obligatoire, jamais montré au client.
   *
   * Sous `b2b_cancel_order:write`, un droit à part : voir les commandes n'est
   * pas pouvoir les annuler. L'auteur vient de la porte (`@StaffUserId()`,
   * l'id de la fiche), jamais du corps.
   *
   * `204` : la commande se relit (`GET :id`). Les refus — déjà annulée, au
   * compte, payée, inscrite au fournil, paiement en traitement, Stripe
   * injoignable — sont des `409` qui portent leur phrase ; un motif vide, un
   * `400`.
   */
  @Post(":id/cancel")
  @RequirePermission("b2b_cancel_order:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, la commande relue est déjà annulée et la règle refuse (409) avant tout appel à Stripe ; l'écriture sous verrou ne s'enregistre qu'une fois (recordOnce)",
  )
  async cancel(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(adminCancelOrderPayloadSchema)) payload: AdminCancelOrderPayload,
  ): Promise<void> {
    await this.commands.execute<CancelOrderCommand, void>(
      new CancelOrderCommand(id, staffUserId, payload.reason),
    );
  }

  // Le devis précède la passation : même geste, même droit (5.1 bis).
  @Post("quote")
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.OK)
  @Idempotent("calcul pur en POST : chiffre la commande en mémoire, n'écrit rien et n'envoie rien")
  async quote(
    @Req() request: AuthenticatedStaffRequest,
    @Body(new ZodBody(orderQuotePayloadSchema)) payload: OrderQuotePayload,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<OrderQuoteView> {
    return this.queries.execute<QuoteOrderQuery, OrderQuoteView>(
      new QuoteOrderQuery(staffUserIdOf(request), payload, true, mayExceedItemLimits(permissions)),
    );
  }

  /**
   * Les commandes, la plus récente en tête, **par page** : `nextCursor` se
   * renvoie en `cursor` pour la suivante. Filtrables par société, clientèle,
   * jours, états, mode et recherche (`AdminOrdersQuery`). La vue
   * `to_review` exige `b2b_order_review:read` (`403` sinon).
   */
  @Get()
  @AgentRead(
    "La liste des commandes, la plus récente d'abord ; filtrable par client, jour, état et mode",
  )
  async list(
    @Query(new ZodQuery(adminOrdersQuerySchema)) filters: AdminOrdersQuery,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<AdminOrdersPage> {
    return this.queries.execute<ListAdminOrdersQuery, AdminOrdersPage>(
      new ListAdminOrdersQuery(filters, hasStaffPermission(permissions, "b2b_order_review:read")),
    );
  }

  /**
   * Passe une commande **au nom d'un client** — au téléphone, en clientèle, ou
   * quand le client n'a pas encore d'accès.
   *
   * L'identité du saisisseur vient de la **porte**, jamais du corps : un client
   * au nom de qui commander se choisit à l'écran, l'auteur d'une trace ne se
   * choisit pas.
   *
   * Une fois par intention : l'écran envoie sa clé (`Idempotency-Key`), tirée
   * une fois par passation voulue ; un double clic rend la même commande.
   */
  @Post()
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.CREATED)
  async place(
    @Req() request: AuthenticatedStaffRequest,
    @Body(new ZodBody(adminPlaceOrderPayloadSchema)) payload: AdminPlaceOrderPayload,
    @IntentKey() intentKey: string,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<AdminPlacedOrderResponse> {
    const placed = await this.commands.execute<
      PlaceOrderForCustomerCommand,
      PlaceOrderForCustomerResult
    >(
      new PlaceOrderForCustomerCommand(
        staffUserIdOf(request),
        payload,
        intentKey,
        mayExceedItemLimits(permissions),
        hasStaffPermission(permissions, "b2b_offer_order:write"),
        hasStaffPermission(permissions, "b2b_counter_accounts:write"),
      ),
    );
    // `exactOptionalPropertyTypes` : `paymentUrl` est présent ou absent, jamais
    // présent-et-indéfini.
    return placed.paymentUrl === undefined
      ? {
          id: placed.id,
          orderNumber: placed.orderNumber,
          settlement: placed.settlement,
          totalCents: placed.totalCents,
        }
      : {
          id: placed.id,
          orderNumber: placed.orderNumber,
          settlement: placed.settlement,
          totalCents: placed.totalCents,
          paymentUrl: placed.paymentUrl,
        };
  }

  /**
   * Une commande, dans la vue du client — plus QUI l'a passée (`AdminOrderView`),
   * que les routes client ne servent pas. Les limites de produit passées
   * n'y sont que pour qui a `lfc_product_limit_override:read`.
   */
  @Get(":id")
  @AgentRead("Une commande en détail : lignes, montants, état et qui l'a passée")
  async one(
    @Param("id") id: string,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<AdminOrderView> {
    return this.queries.execute<GetAdminOrderQuery, AdminOrderView>(
      new GetAdminOrderQuery(id, mayReadItemLimitOverrides(permissions)),
    );
  }

  /**
   * **L'historique** d'une commande : les faits du journal qui la concernent,
   * du plus récent au plus ancien, bornés à 200 (page-commandes, §3 bis).
   * Même garde que le détail : `b2b_orders:read`, par le verbe.
   */
  @Get(":id/history")
  @AgentRead(
    "L'historique d'une commande : deux cents faits au plus, du plus récent au plus ancien",
  )
  history(@Param("id") id: string): Promise<readonly ActivityEventView[]> {
    return this.queries.execute<GetAdminOrderHistoryQuery, readonly ActivityEventView[]>(
      new GetAdminOrderHistoryQuery(id),
    );
  }

  /**
   * **La preuve de livraison** — remise en main propre ou dépôt à la porte —,
   * pour répondre à une contestation. `proof: null` : pas remise à la porte.
   *
   * Sous `delivery_proofs:read`, SEUL, depuis le 2026-10-02 (lot « correctifs
   * de droits ») — `b2b_orders:read` avant : voir une commande n'est pas voir
   * la porte d'un client ni sa signature. Les deux pièces suivent.
   */
  @Get(":id/delivery-proof")
  @AgentRead("La preuve de livraison d'une commande : remise en main propre ou dépôt")
  @RequirePermission(DELIVERY_PROOF_PERMISSION)
  handoverProof(@Param("id") id: string): Promise<OrderHandoverProofResponse> {
    return this.queries.execute<GetOrderHandoverProofQuery, OrderHandoverProofResponse>(
      new GetOrderHandoverProofQuery(id),
    );
  }

  /**
   * La photo de la remise. La pièce est retrouvée par la COMMANDE, jamais
   * par une clé reçue d'ici : une autre commande, ou aucune, rend 404.
   */
  @Get(":id/delivery-proof/photo")
  @RequirePermission(DELIVERY_PROOF_PERMISSION)
  handoverProofPhoto(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return this.serveProofImage(id, "photo", response);
  }

  /** La signature au doigt, quand la remise en porte une. */
  @Get(":id/delivery-proof/signature")
  @RequirePermission(DELIVERY_PROOF_PERMISSION)
  handoverProofSignature(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return this.serveProofImage(id, "signature", response);
  }

  private async serveProofImage(
    id: string,
    piece: "photo" | "signature",
    response: Response,
  ): Promise<StreamableFile> {
    const image = await this.queries.execute<GetOrderHandoverProofImageQuery, StoredDocument>(
      new GetOrderHandoverProofImageQuery(id, piece),
    );
    // `no-store`, pas l'`immutable` des cartes à photo : l'URL ne change pas
    // quand la pièce est effacée, et une photo de personne ne doit pas
    // survivre à sa purge dans le cache d'un poste.
    response.setHeader("Content-Type", image.contentType);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(image.bytes);
  }

  /**
   * Le **bon de commande en PDF** — celui du client, pas un exemplaire de bureau.
   *
   * 🔴 Il n'y a **pas de version staff**, sur décision explicite. Une feuille
   * enrichie côté bureau ferait parler de deux papiers : celui que le client
   * lit au téléphone et celui qu'on a sous les yeux. Le seul document qui
   * compte est celui qu'il peut nous opposer.
   *
   * Même clé d'archive que la surface cliente, donc **les mêmes octets** : si le
   * client l'a déjà téléchargé, c'est sa copie qu'on ouvre — et si c'est le
   * bureau qui le tire en premier, c'est celle-là que le client recevra.
   *
   * Le mur est celui de `@AdminSurface` : le staff voit toutes les commandes.
   */
  @Get(":id/bon.pdf")
  async bonPdf(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const pdf = await this.queries.execute<GetAdminOrderSheetPdfQuery, OrderSheetPdf>(
      new GetAdminOrderSheetPdfQuery(id),
    );
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(pdf.fileName, "confirmation-de-commande.pdf")),
    );
    return new StreamableFile(pdf.bytes);
  }
}

/**
 * Qui saisit, résolu par `StaffAccessGuard`. Le `?` du type l'autorise à
 * manquer ; en pratique le guard a couru avant nous, mais on refuse plutôt que
 * d'écrire une commande sans auteur — c'est cette colonne qui distingue une
 * commande saisie d'une commande passée par le client.
 */
function staffUserIdOf(request: AuthenticatedStaffRequest): string {
  const staffUserId = request.access?.staffUserId;
  if (staffUserId === undefined || staffUserId === "") {
    throw new UnauthorizedException("Identité staff absente de la requête.");
  }
  return staffUserId;
}
