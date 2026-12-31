import type { AppConfig } from "../../../../platform/config/app-config.js";
import type { PlannedColumnRecovery } from "../../../../recurring/channels/commerce/index.js";
import type {
  CardPayments,
  PreparedCardPayment,
} from "../../../../payment/channels/requests/index.js";
import type { Order } from "../../domain/entities/order.js";
import type { OrderCutoffWaiverGate } from "../../domain/ports/order-cutoff-waiver.gate.js";
import type { OrderGuardReader } from "../../domain/ports/order-guard.reader.js";
import type { PlacedOrder } from "../../domain/ports/order.repository.js";
import type { OrderRecipientReader } from "../../domain/ports/order-recipient.reader.js";
import type { PayerCommitmentRequirements } from "../../domain/ports/payer-commitment-requirements.js";
import {
  type ExternalOrderNumberPolicy,
  NO_EXTERNAL_ORDER_NUMBER,
} from "../../domain/ports/external-order-number-policy.js";
import type { ExternalOrderNumber } from "../../domain/value-objects/external-order-number.js";
import { isCounterEntry } from "../../domain/services/order-supply-rules.js";
import { paymentUrlFor } from "../../domain/services/payment-link.js";
import { ensureTotalSeen } from "../../domain/services/seen-total.js";
import type { PlaceOrderForCustomerResult } from "../commands/place-order-for-customer.command.js";
import { commitOrderBudget } from "./order-budget-commitment.js";
import { takeInvoiceSeparation } from "./order-invoice-separation.js";
import { takeExternalOrderNumber } from "./order-external-order-number.js";
import { orderCardLabel, orderCardPayer } from "./order-card-label.js";
import { ORDER_CARD_SUBJECT_TYPE, orderCardSubject, orderCardTag } from "./order-card-subject.js";
import type { DraftPolicy, OrderDrafting } from "./order-drafting.service.js";
import type { ShelfCircuit } from "./shelf-circuit.service.js";
import { prepareStaffOrder } from "./staff-order-preparation.js";
import {
  passedLimitsOf,
  type StaffOrderToWrite,
  StaffOrderWriting,
  type StaffOrderWritingPorts,
  type StaffPlacementBinding,
} from "./staff-order-writing.js";
import { staffSettlementRefusal } from "./staff-settlement-refusal.js";
import {
  NO_COUNTER_CEILING_CHECK,
  type CounterAccountCeilingCheck,
} from "./counter-account-ceiling-check.js";
import type { AdminPlaceOrderPayload } from "@lfd/contracts";
import { PlannedColumnRecoveryUnwiredError } from "../../domain/errors/planned-column-recovery-unwired.error.js";

/** Ce que la passation de l'équipe lit et écrit. */
export interface StaffOrderPlacementPorts extends StaffOrderWritingPorts {
  readonly guard: OrderGuardReader;
  readonly drafting: OrderDrafting;
  readonly payments: CardPayments;
  readonly config: AppConfig;
  readonly waivers: OrderCutoffWaiverGate;
  readonly shelf: ShelfCircuit;
  readonly commitments: PayerCommitmentRequirements;
  /** Le client de la commande, nommé chez le prestataire (le-pointage-stripe.md, § 7). */
  readonly recipients: OrderRecipientReader;
  /** Le plafond d'un compte du comptoir (§ 3.3) ; absent, aucun plafond n'est jugé. */
  readonly ceiling?: Pick<CounterAccountCeilingCheck, "refusalFor">;
  /** Le réglage « Ce client donne une référence de commande » ; absent, aucune société n'en donne. */
  readonly externalOrderNumbers?: ExternalOrderNumberPolicy;
  /**
   * La reprise d'une colonne du planificateur ; absente, une saisie qui en
   * nomme une est refusée plutôt que passée sans la solder.
   */
  readonly plannedColumns?: PlannedColumnRecovery;
}

/** Une saisie de l'équipe : qui saisit, ce qu'il saisit, et son droit de passer une limite. */
export interface StaffPlacementRequest {
  readonly staffUserId: string;
  readonly payload: AdminPlaceOrderPayload;
  readonly exceedItemLimits: boolean;
  /** Son droit `b2b_counter_accounts:write` : régler au compte d'un compte du comptoir. */
  readonly chargesCounterAccounts?: boolean;
  /**
   * Ce qui est repris de la commande d'origine (§ 2 — le reliquat
   * transformé) : sa référence de commande, sans rejuger le réglage, et sa
   * facture à part. Absent : la saisie
   * ordinaire, dont la référence se juge contre le réglage (§ 2).
   */
  readonly inherited?: {
    readonly externalOrderNumber: ExternalOrderNumber | null;
    /** La commande dont la facture à part porte l'origine ; absente : la facture habituelle. */
    readonly separateInvoiceOrderId?: string;
  };
  /**
   * La commande planifiée manquée que la saisie reprend
   * (`plan-reprise-commande-sans-creneau.md`, § 3.3) : sa provenance, et la
   * colonne soldée dans la transaction. Seule la saisie pour un client la
   * renseigne ; le comptoir, l'offerte et le reliquat n'en passent jamais.
   */
  readonly plannedColumnId?: string;
}

/**
 * **La passation par l'équipe, une fois l'intention réclamée** — partagée par
 * la saisie ordinaire (`PlaceOrderForCustomerHandler`) et la transformation
 * d'un reliquat (`ConvertBackorderHandler`), qui ne diffèrent que par leur
 * politique de composition et ce qu'elles écrivent avec la commande. Une
 * seconde copie aurait fini par oublier la dérogation, le règlement ou le
 * total vu, sur le chemin qu'on teste le moins.
 *
 * Dans l'ordre : la composition ({@link prepareStaffOrder}), le motif d'une
 * limite passée, l'engagement budgétaire, la facture à part, le total vu, le règlement (le lien
 * part au prestataire HORS transaction), puis l'écriture commune
 * ({@link StaffOrderWriting}), où elle ajoute la dérogation consommée, la
 * carte rattachée et la commande planifiée soldée.
 */
export class StaffOrderPlacement {
  private readonly writing: StaffOrderWriting;

  constructor(private readonly ports: StaffOrderPlacementPorts) {
    this.writing = new StaffOrderWriting(ports);
  }

  async place(
    request: StaffPlacementRequest,
    policy: DraftPolicy,
    binding: StaffPlacementBinding,
    seal: (result: PlaceOrderForCustomerResult) => Promise<void>,
  ): Promise<PlaceOrderForCustomerResult> {
    const { payload } = request;
    const { order, waiverUsed, exceeded } = await prepareStaffOrder(
      { guard: this.ports.guard, drafting: this.ports.drafting },
      request.staffUserId,
      payload,
      "checkout",
      request.exceedItemLimits,
      policy,
    );
    // Le motif d'une limite de produit passée, avant tout règlement : un
    // refus ici ne crée aucun lien et rend la clé d'intention.
    const passed = passedLimitsOf(order, exceeded, payload.itemLimitOverrideReason);
    // L'engagement budgétaire d'un payeur public (E2′) : l'estimation ne le
    // juge pas, la passation si — avant le règlement et le lien.
    await commitOrderBudget(order, payload.budgetCommitment, this.ports.commitments);
    // La référence de commande du client (§ 2), avant le règlement et le lien ;
    // reprise telle quelle d'une commande d'origine (§ 2).
    if (request.inherited === undefined) {
      await takeExternalOrderNumber(
        order,
        payload.companyId,
        payload.externalOrderNumber,
        this.ports.externalOrderNumbers ?? NO_EXTERNAL_ORDER_NUMBER,
      );
    } else {
      order.inheritExternalOrderNumber(request.inherited.externalOrderNumber);
      order.inheritSeparateInvoice(
        request.inherited.separateInvoiceOrderId ?? null,
        payload.settlement === "account",
      );
    }
    // « Facturer à part » : ses refus précèdent le règlement et le lien.
    await takeInvoiceSeparation(order, payload, this.ports.commitments);
    // Le total que l'estimation a montré, avant le règlement (T2) : un refus ici
    // précède celui du compte sans crédit et ne crée aucun lien.
    ensureTotalSeen(order.totalCents, payload.expectedTotalCents);
    const intent = await this.settle(order, payload, request.chargesCounterAccounts ?? false);
    return this.write(
      {
        order,
        staffUserId: request.staffUserId,
        buyerUserId: payload.buyerUserId,
        companyId: payload.companyId,
        serviceDay: payload.requestedDeliveryDate,
        passed,
      },
      { request, intent, waiverUsed, binding, seal },
    );
  }

  /** La réponse de la passation — celle que le rejeu rendra à l'identique. */
  private resultOf(
    placed: PlacedOrder,
    order: Order,
    payload: AdminPlaceOrderPayload,
    hasIntent: boolean,
  ): PlaceOrderForCustomerResult {
    const paymentUrl = hasIntent
      ? paymentUrlFor(this.ports.config.clientBaseUrl(), placed.id)
      : undefined;
    return {
      id: placed.id,
      orderNumber: placed.orderNumber,
      settlement: payload.settlement,
      totalCents: order.totalCents,
      ...(paymentUrl === null || paymentUrl === undefined ? {} : { paymentUrl }),
    };
  }

  /**
   * L'écriture commune, avec ce qu'une société a seule. Un refus annule l'intention du
   * lien, qui ne servirait plus à rien.
   */
  private async write(
    entry: StaffOrderToWrite,
    own: {
      readonly request: StaffPlacementRequest;
      readonly intent: PreparedCardPayment | null;
      readonly waiverUsed: string | null;
      readonly binding: StaffPlacementBinding;
      readonly seal: (result: PlaceOrderForCustomerResult) => Promise<void>;
    },
  ): Promise<PlaceOrderForCustomerResult> {
    const { ports } = this;
    const { request, intent, waiverUsed, binding, seal } = own;
    try {
      return await this.writing.write(entry, {
        binding,
        seal,
        place: (order) => this.placeWithProvenance(order, request),
        // La dérogation se dépense avec la commande : une course perdue annule
        // l'une et l'autre, et la clé d'intention est rendue.
        spend: async (placed) => {
          if (waiverUsed !== null) {
            await ports.waivers.consume(waiverUsed, placed.id, ports.clock.now());
          }
        },
        attachPayment: async (placed) => {
          if (intent !== null) {
            await ports.payments.attach(orderCardSubject(placed.id), intent, "first");
          }
        },
        resultOf: (placed) => this.resultOf(placed, entry.order, request.payload, intent !== null),
      });
    } catch (error) {
      if (intent !== null) {
        await ports.payments.release(intent);
      }
      throw error;
    }
  }

  /**
   * La commande, et la colonne qu'elle reprend s'il y en a une. L'unicité de
   * la provenance répond d'abord à une colonne déjà servie
   * (`PlannedColumnAlreadyServedError`) ; la colonne refuse ensuite ce
   * qu'elle ne peut pas devenir. Un refus annule la transaction : aucune
   * commande sans sa colonne, ni l'inverse.
   */
  private async placeWithProvenance(
    order: Order,
    request: StaffPlacementRequest,
  ): Promise<PlacedOrder> {
    const columnId = request.plannedColumnId;
    if (columnId === undefined) {
      return this.ports.orders.place(order);
    }
    const recovery = this.ports.plannedColumns;
    if (recovery === undefined) {
      throw new PlannedColumnRecoveryUnwiredError();
    }
    const written = await this.ports.orders.place(order, { plannedColumnId: columnId });
    await recovery.recover({
      companyId: request.payload.companyId,
      columnId,
      orderId: written.id,
      serviceDay: request.payload.requestedDeliveryDate,
    });
    return written;
  }

  /**
   * Décide le règlement. `account` exige un crédit réellement accordé — sans quoi
   * un écran de back-office suffirait à en inventer un. `link` crée l'intention
   * Stripe, sauf sur un total nul où il n'y a rien à encaisser — et, sur la
   * vitrine, suit le réglage du pro sans crédit (Q7).
   */
  private async settle(
    order: Order,
    payload: AdminPlaceOrderPayload,
    chargesCounterAccounts: boolean,
  ): Promise<PreparedCardPayment | null> {
    const { settlement, companyId } = payload;
    // Le prédicat que l'estimation partage (lot P2) : ici, il refuse.
    const refusal = await staffSettlementRefusal(
      { guard: this.ports.guard, shelf: this.ports.shelf },
      order,
      settlement,
      companyId,
      isCounterEntry(payload.entryOrigin, payload.entryShortcut),
      chargesCounterAccounts,
    );
    if (refusal !== null) {
      throw refusal;
    }
    const overCeiling = await (this.ports.ceiling ?? NO_COUNTER_CEILING_CHECK).refusalFor({
      companyId,
      settlement,
      counterAccountPath:
        isCounterEntry(payload.entryOrigin, payload.entryShortcut) && chargesCounterAccounts,
      totalCents: order.totalCents,
    });
    if (overCeiling !== null) {
      throw overCeiling;
    }
    // Le choix de l'équipe, gardé avant `deferPayment` : une vente au compte
    // ramenée à zéro par une remise reste une vente au compte.
    if (settlement !== "offered") {
      order.intendSettlement(settlement === "account" ? "account" : "card");
    }
    if (settlement === "account" || order.totalCents <= 0) {
      // Au compte, ou rien à encaisser : un lien de règlement à 0 € enverrait
      // le client sur une page qui n'a rien à lui demander.
      order.deferPayment();
      return null;
    }
    const { prepared } = await this.ports.payments.prepare(
      ORDER_CARD_SUBJECT_TYPE,
      order.totalCents,
      orderCardTag(companyId),
      orderCardLabel({
        channel: "staff",
        kind: "first",
        orderId: null,
        orderNumber: null,
        // Le client de la commande : c'est lui qui suit le lien de règlement.
        payer: await orderCardPayer(this.ports.recipients, payload.buyerUserId),
      }),
    );
    order.payByCard(prepared.providerRef);
    return prepared;
  }
}
