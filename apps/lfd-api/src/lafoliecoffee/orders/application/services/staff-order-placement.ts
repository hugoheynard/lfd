import { orderPretaxCents } from "@lfd/money";

import type { AppConfig } from "../../../../platform/config/app-config.js";
import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import type { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import type { Clock } from "../../../../platform/time/clock.js";
import { CommerceOrderPlacedFact } from "../../../../delivery/channels/commerce/index.js";
import type { PlannedColumnRecovery } from "../../../../recurring/channels/commerce/index.js";
import type {
  CardPayments,
  PreparedCardPayment,
} from "../../../../payment/channels/requests/index.js";
import type { ExceededItemLimit } from "../../../order-cutoffs/index.js";
import type { Order } from "../../domain/entities/order.js";
import { OrderPlacedEvent } from "../../domain/events/order-placed.event.js";
import type { ItemLimitOverrideRecorder } from "../../domain/ports/item-limit-override.recorder.js";
import type { OrderCutoffWaiverGate } from "../../domain/ports/order-cutoff-waiver.gate.js";
import type { OrderGuardReader } from "../../domain/ports/order-guard.reader.js";
import type { OrderRepository, PlacedOrder } from "../../domain/ports/order.repository.js";
import type { OrderRecipientReader } from "../../domain/ports/order-recipient.reader.js";
import type { PayerCommitmentRequirements } from "../../domain/ports/payer-commitment-requirements.js";
import {
  type ExternalOrderNumberPolicy,
  NO_EXTERNAL_ORDER_NUMBER,
} from "../../domain/ports/external-order-number-policy.js";
import type { ExternalOrderNumber } from "../../domain/value-objects/external-order-number.js";
import {
  itemLimitOverridesOf,
  justifyItemLimitOverrides,
} from "../../domain/services/item-limit-overrides.js";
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
import { publishOrderOffered } from "./order-offering.js";
import type { ShelfCircuit } from "./shelf-circuit.service.js";
import { prepareStaffOrder } from "./staff-order-preparation.js";
import { staffSettlementRefusal } from "./staff-settlement-refusal.js";
import {
  NO_COUNTER_CEILING_CHECK,
  type CounterAccountCeilingCheck,
} from "./counter-account-ceiling-check.js";
import type { AdminPlaceOrderPayload } from "@lfd/contracts";
import { PlannedColumnRecoveryUnwiredError } from "../../domain/errors/planned-column-recovery-unwired.error.js";

/** Ce que la passation de l'équipe lit et écrit. */
export interface StaffOrderPlacementPorts {
  readonly guard: OrderGuardReader;
  readonly drafting: OrderDrafting;
  readonly orders: OrderRepository;
  readonly payments: CardPayments;
  readonly events: DomainEventPublisher;
  readonly config: AppConfig;
  readonly waivers: OrderCutoffWaiverGate;
  readonly clock: Clock;
  readonly unitOfWork: UnitOfWork;
  readonly durable: DurablePublisher;
  readonly shelf: ShelfCircuit;
  readonly commitments: PayerCommitmentRequirements;
  readonly overrides: ItemLimitOverrideRecorder;
  readonly ids: IdGenerator;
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
 * Ce qu'un cas d'usage écrit avec la commande, dans SA transaction : au début,
 * avant la journée tenue ; puis la commande écrite, avant que la clé
 * d'intention se scelle. Un refus de l'un annule la commande.
 */
export interface StaffPlacementBinding {
  readonly beforePlace: () => Promise<void>;
  readonly afterPlace: (placed: PlacedOrder) => Promise<void>;
}

/** La saisie ordinaire : rien d'autre ne s'écrit avec la commande. */
export const ORDINARY_STAFF_PLACEMENT: StaffPlacementBinding = {
  beforePlace: () => Promise.resolve(),
  afterPlace: () => Promise.resolve(),
};

/** Ce que la commande doit à son heure limite, à solder dans sa transaction. */
interface DeadlineDebts {
  readonly waiverUsed: string | null;
  readonly exceeded: readonly ExceededItemLimit[];
  /** Le motif des dépassements, `null` quand rien n'est dépassé. */
  readonly overrideReason: string | null;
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
 * part au prestataire HORS transaction), puis la transaction — la journée
 * tenue, la commande, la dérogation consommée, les limites consignées, la
 * carte rattachée, les faits, la clé scellée — et le fait de domaine.
 */
export class StaffOrderPlacement {
  constructor(private readonly ports: StaffOrderPlacementPorts) {}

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
    const overrideReason = justifyItemLimitOverrides(
      exceeded,
      payload.itemLimitOverrideReason,
      order.amounts().lines,
    );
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
    const { placed, result } = await this.persist(
      order,
      request,
      intent,
      { waiverUsed, exceeded, overrideReason },
      { binding, seal },
    );
    // Le fait de domaine porte l'ACHETEUR, pas le commercial : c'est bien ce
    // client-là qui vient de commander, et le journal croissance compte des
    // clients. Qui a saisi est sur la commande, où c'est une trace, pas un signal.
    this.ports.events.publish(
      new OrderPlacedEvent(
        placed.id,
        placed.orderNumber,
        payload.buyerUserId,
        payload.companyId,
        order.totalCents,
        orderPretaxCents(order.amounts()),
        order.clientele,
      ),
    );
    return result;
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
   * La commande et le fait qui fait situer son adresse (CA0), ensemble. La
   * journée — ou, sur stock, la vitrine (plan du jour J, §12) — d'abord, sous
   * son verrou : l'arrêt du plan ou une passation concurrente ne passent plus
   * entre la composition et l'écriture (lot O3, S5). Un refus annule
   * l'intention du lien, qui ne servirait plus à rien. La clé d'intention se
   * scelle dans la même transaction : une commande écrite a toujours sa clé
   * résolue.
   */
  private async persist(
    order: Order,
    request: StaffPlacementRequest,
    intent: PreparedCardPayment | null,
    debts: DeadlineDebts,
    {
      binding,
      seal,
    }: {
      readonly binding: StaffPlacementBinding;
      readonly seal: (result: PlaceOrderForCustomerResult) => Promise<void>;
    },
  ): Promise<{ readonly placed: PlacedOrder; readonly result: PlaceOrderForCustomerResult }> {
    const { payload } = request;
    const { ports } = this;
    try {
      return await ports.unitOfWork.run(async () => {
        await binding.beforePlace();
        await ports.drafting.holdSupply(order, payload.requestedDeliveryDate);
        const written = await this.placeWithProvenance(order, request);
        // La dérogation se dépense avec la commande : une course perdue
        // annule l'une et l'autre, et la clé d'intention est rendue.
        if (debts.waiverUsed !== null) {
          await ports.waivers.consume(debts.waiverUsed, written.id, ports.clock.now());
        }
        await this.recordOverrides(written.id, request, debts);
        if (intent !== null) {
          await ports.payments.attach(orderCardSubject(written.id), intent, "first");
        }
        await ports.durable.publish(new CommerceOrderPlacedFact(written.id).durableFact());
        // Le témoin d'une commande offerte : dans la même transaction que la commande.
        await publishOrderOffered(ports.durable, order, written, {
          buyerUserId: payload.buyerUserId,
          staffUserId: request.staffUserId,
        });
        await binding.afterPlace(written);
        const result = this.resultOf(written, order, payload, intent !== null);
        await seal(result);
        return { placed: written, result };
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
   * Les limites de produit passées, consignées avec la commande : une ligne
   * par SKU, qui, pourquoi et la limite telle qu'elle jugeait.
   */
  private async recordOverrides(
    orderId: string,
    request: StaffPlacementRequest,
    debts: DeadlineDebts,
  ): Promise<void> {
    const serviceDay = request.payload.requestedDeliveryDate;
    if (debts.overrideReason === null || serviceDay === null) {
      return;
    }
    await this.ports.overrides.record(
      itemLimitOverridesOf({
        exceeded: debts.exceeded,
        orderId,
        staffUserId: request.staffUserId,
        reason: debts.overrideReason,
        serviceDay,
        origin: "placement",
        at: this.ports.clock.now(),
        nextId: () => this.ports.ids.next(),
      }),
    );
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
