import {
  FOLIE_EVENT_SELECTION_HEADER,
  type FolieEventPaymentStartView,
} from "@lfd/folie-event-contracts";
import {
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { GetCardPublishableKeyQuery } from "../../../../payment/channels/requests/index.js";
import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { OpenPurchaseQuery, type OpenedPurchase } from "../application/open-purchase.js";
import { PaySelectionCommand } from "../application/pay-selection.js";

/** Par IP, un premier filtre en mémoire, comme la sélection : la défense est le secret. */
const REQUESTS_PER_IP = 20;
const MINUTE_MS = 60_000;

function secretOf(header: string | undefined): string | null {
  const secret = header?.trim() ?? "";
  return secret === "" ? null : secret;
}

/** La clé publique du compte qui encaisse la commande. */
export interface FolieEventCardKeyView {
  readonly publishableKey: string;
}

/**
 * **Payer sa sélection** (`plan-e4.md`, § 5.3 et § 9), sans compte, sous
 * `/folie-event/public` : le secret de la sélection, dans l'en-tête
 * `X-Folie-Event-Selection-Token`, ouvre le paiement et la commande qui en naît ; un
 * secret absent ou faux répond le même 404 qu'une sélection inconnue.
 *
 * Refus : sélection échue, ou dont le paiement a été abandonné (409), vide
 * (409), gratuite (409), soirée sans compte qui encaisse (409), commande déjà
 * payée (409), débit dépassé (429).
 */
@Controller("public")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
@Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
export class PublicPurchasesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** L'instruction de collecte ; `no-store` : elle porte le secret de l'intention. */
  @Post("selections/:selectionId/pay")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @Idempotent(
    "par nature : une commande par sélection (purchase_one_per_selection) et un premier paiement par sujet (card_payment_first_per_subject_key) — rejoué, il rend l'intention déjà rattachée, relue chez le prestataire",
  )
  pay(
    @Headers(FOLIE_EVENT_SELECTION_HEADER) secret: string | undefined,
    @Param("selectionId") selectionId: string,
  ): Promise<FolieEventPaymentStartView> {
    return this.commands.execute<PaySelectionCommand, FolieEventPaymentStartView>(
      new PaySelectionCommand(selectionId, secretOf(secret)),
    );
  }

  /** Demandée APRÈS « payer » : la clé se relit sur la ligne du paiement (`plan-e4.md`, § 13). */
  @Get("purchases/:purchaseId/card-key")
  @Header("Cache-Control", "no-store")
  async cardKey(
    @Headers(FOLIE_EVENT_SELECTION_HEADER) secret: string | undefined,
    @Param("purchaseId") purchaseId: string,
  ): Promise<FolieEventCardKeyView> {
    const { subjectType, subjectId } = await this.queries.execute<
      OpenPurchaseQuery,
      OpenedPurchase
    >(new OpenPurchaseQuery(purchaseId, secretOf(secret)));
    const publishableKey = await this.queries.execute<GetCardPublishableKeyQuery, string>(
      new GetCardPublishableKeyQuery(subjectType, subjectId),
    );
    return { publishableKey };
  }
}
