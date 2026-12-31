import {
  type AttachedCardPayment,
  type CardPaymentCancellation,
  type CardPaymentPreparation,
  CardPayments,
  type CardProviderSettlement,
  type PreparedCardPayment,
  type RetrievedCardPayment,
} from "../../../../../payment/channels/requests/index.js";
import { AppConfig } from "../../../../../platform/config/app-config.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import type { DurableFact } from "../../../../../platform/outbox/durable-event.js";
import { DurablePublisher } from "../../../../../platform/outbox/durable-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { ExceededItemLimit } from "../../../../order-cutoffs/index.js";
import { ProposedThirdPartyApps } from "../../../../third-party-apps/domain/ports/__tests__/third-party-app-choices-doubles.js";
import { CustomerCancellationDeadline } from "../../../cancellation/application/services/customer-cancellation-deadline.js";
import { FixedCancellationSettings } from "../../../cancellation/application/commands/__tests__/customer-cancellation-doubles.js";
import { RecordedOverrides } from "../../../domain/ports/__tests__/item-limit-override-doubles.js";
import type { OrderCutoffWaiverGate } from "../../../domain/ports/order-cutoff-waiver.gate.js";
import type { OrderGuardReader } from "../../../domain/ports/order-guard.reader.js";
import { FixedCommitmentTerms } from "../../commands/__tests__/commitment-doubles.js";
import {
  capturingRepo,
  counterPayload,
  drafting,
  FixedParticularStandings,
  PARTICULAR,
  STAFF,
} from "../../commands/__tests__/counter-particular-scene.js";
import { FixedRecipients } from "../../commands/__tests__/intake-doubles.js";
import { openPlanGate } from "../../commands/__tests__/plan-doubles.js";
import { OfferedParticularPlacement } from "../offered-particular-placement.js";
import { type OrderDrafting, PLACEMENT_POLICY } from "../order-drafting.service.js";
import { ShopTillParticularPlacement } from "../shop-till-particular-placement.js";
import { StaffOrderPlacement } from "../staff-order-placement.js";
import { type StaffPlacementBinding } from "../staff-order-writing.js";
import { counterFichePromotionBuyer } from "./counter-fiche-promotion-buyer.doubles.js";
import { shelfCircuitOf } from "./shelf-circuit-doubles.js";

/**
 * **L'ordre des écritures des trois passations de l'équipe**, au complet : la
 * journée tenue avant la commande, les limites consignées et les faits avec
 * elle, la clé scellée en dernier, et l'événement seulement ensuite. Réunir
 * leurs écritures ne doit rien y déplacer
 * (`documentation/commandes/passation/plan-saisie-pro-et-particulier.md`, L0).
 */

const NOW = new Date("2026-01-15T09:00:00.000Z");
const REASON = "Le client a prévenu trop tard";
const OFFER = { nature: "goodwill" as const, note: "Un geste", notifyCustomer: false };
const EXCEEDED: ExceededItemLimit = {
  sku: "VIE-001",
  rule: { daysBefore: 2, time: "10:00", graceMinutes: 0 },
  limit: NOW,
};

class TracingDurable extends DurablePublisher {
  constructor(private readonly trace: string[]) {
    super();
  }
  publish(fact: DurableFact): Promise<void> {
    this.trace.push(fact.type);
    return Promise.resolve();
  }
}

class TracingEvents extends DomainEventPublisher {
  constructor(private readonly trace: string[]) {
    super();
  }
  publish(): void {
    this.trace.push("event");
  }
  publishTraced(): Promise<void> {
    return Promise.reject(new Error("non utilisé"));
  }
}

class TracingPayments extends CardPayments {
  constructor(private readonly trace: string[]) {
    super();
  }
  prepare(_type: string, amountCents: number): Promise<CardPaymentPreparation> {
    this.trace.push("prepare-link");
    return Promise.resolve({
      prepared: { account: "lfc-stripe", providerRef: "pi_1", amountCents },
      collection: { kind: "embedded", provider: "stripe", publishableKey: "pk", token: "secret" },
    });
  }
  attach(_subject: unknown, prepared: PreparedCardPayment): Promise<AttachedCardPayment> {
    this.trace.push("attach-link");
    return Promise.resolve({ paymentId: "pay_1", providerRef: prepared.providerRef });
  }
  release(): Promise<void> {
    this.trace.push("release-link");
    return Promise.resolve();
  }
  retrieve(): Promise<RetrievedCardPayment> {
    return Promise.reject(new Error("non utilisé"));
  }
  cancel(): Promise<CardPaymentCancellation> {
    return Promise.reject(new Error("non utilisé"));
  }
  adopt(): Promise<string> {
    return Promise.reject(new Error("non utilisé"));
  }
  settleFromProvider(): Promise<CardProviderSettlement> {
    return Promise.reject(new Error("non utilisé"));
  }
}

class ShopConfig extends AppConfig {
  override clientBaseUrl(): string {
    return "https://boutique.test";
  }
}

const memberOfActiveCompany: OrderGuardReader = {
  roleOf: () => Promise.resolve("owner"),
  staffEntryRoleOf: () => Promise.resolve("owner"),
  companyStatusOf: () => Promise.resolve("active"),
  settlesOnAccount: () => Promise.resolve("granted"),
  isPublicPayer: () => Promise.resolve(false),
};

/** La composition réelle, qui déclare une limite passée et une dérogation à dépenser. */
function indebtedDrafting(trace: string[], waiverUsed: string | null): OrderDrafting {
  const composition = drafting();
  const draft = composition.draft.bind(composition);
  const hold = composition.holdSupply.bind(composition);
  composition.draft = async (...args) => ({
    ...(await draft(...args)),
    waiverUsed,
    exceeded: [EXCEEDED],
  });
  composition.holdSupply = (...args) => {
    trace.push("hold");
    return hold(...args);
  };
  return composition;
}

function scene(waiverUsed: string | null = null) {
  const trace: string[] = [];
  const binding: StaffPlacementBinding = {
    beforePlace: () => {
      trace.push("before");
      return Promise.resolve();
    },
    afterPlace: () => {
      trace.push("after");
      return Promise.resolve();
    },
  };
  const waivers: OrderCutoffWaiverGate = {
    consume: () => {
      trace.push("waiver");
      return Promise.resolve();
    },
  };
  const shared = {
    drafting: indebtedDrafting(trace, waiverUsed),
    orders: capturingRepo([], trace),
    events: new TracingEvents(trace),
    unitOfWork: new DirectUnitOfWork(),
    durable: new TracingDurable(trace),
    overrides: new RecordedOverrides(trace),
    clock: new FixedClock(NOW),
    ids: new FixedIdGenerator("ovr"),
  };
  const particular = {
    ...shared,
    particulars: new FixedParticularStandings({ [PARTICULAR]: "particular" }),
    promotionBuyers: counterFichePromotionBuyer(),
    cancellationDeadline: new CustomerCancellationDeadline(new FixedCancellationSettings()),
    thirdPartyApps: new ProposedThirdPartyApps(),
  };
  return {
    trace,
    binding,
    seal: (): Promise<void> => {
      trace.push("seal");
      return Promise.resolve();
    },
    shopTill: new ShopTillParticularPlacement(particular),
    offered: new OfferedParticularPlacement(particular),
    staff: new StaffOrderPlacement({
      ...shared,
      guard: memberOfActiveCompany,
      payments: new TracingPayments(trace),
      config: new ShopConfig(),
      waivers,
      shelf: shelfCircuitOf(openPlanGate()),
      commitments: new FixedCommitmentTerms(),
      recipients: new FixedRecipients(),
    }),
  };
}

describe("l'ordre des écritures d'une passation par l'équipe", () => {
  it("un particulier, réglé en boutique", async () => {
    const { shopTill, trace, binding, seal } = scene();
    await shopTill.place(
      {
        staffUserId: STAFF,
        exceedItemLimits: true,
        payload: counterPayload({ itemLimitOverrideReason: REASON }),
      },
      PLACEMENT_POLICY,
      binding,
      seal,
    );
    expect(trace).toEqual([
      "before",
      "hold",
      "place",
      "overrides",
      "commerce.order_placed",
      "after",
      "seal",
      "event",
    ]);
  });

  it("un particulier, offerte : le témoin de l'offre suit le fait de la commande", async () => {
    const { offered, trace, binding, seal } = scene();
    await offered.place(
      {
        staffUserId: STAFF,
        exceedItemLimits: true,
        payload: {
          ...counterPayload({ itemLimitOverrideReason: REASON }),
          offer: OFFER,
          expectedTotalCents: 0,
        },
      },
      PLACEMENT_POLICY,
      binding,
      seal,
    );
    expect(trace).toEqual([
      "before",
      "hold",
      "place",
      "overrides",
      "commerce.order_placed",
      "order.offered",
      "after",
      "seal",
      "event",
    ]);
  });

  const link = {
    staffUserId: STAFF,
    exceedItemLimits: true,
    payload: {
      ...counterPayload({ itemLimitOverrideReason: REASON }),
      companyId: "c1",
      settlement: "link" as const,
    },
  };

  it("un pro, par lien : le lien se prépare avant tout, la dérogation se dépense avec la commande", async () => {
    const { staff, trace, binding, seal } = scene("waiver_1");
    await staff.place(link, PLACEMENT_POLICY, binding, seal);
    expect(trace).toEqual([
      "prepare-link",
      "before",
      "hold",
      "place",
      "waiver",
      "overrides",
      "attach-link",
      "commerce.order_placed",
      "after",
      "seal",
      "event",
    ]);
  });

  it("un pro, par lien : un échec d'écriture rend le lien, sans sceau ni événement", async () => {
    const { staff, trace, binding, seal } = scene();
    await expect(
      staff.place(
        link,
        PLACEMENT_POLICY,
        { ...binding, afterPlace: () => Promise.reject(new Error("refus")) },
        seal,
      ),
    ).rejects.toThrow("refus");
    expect(trace).toEqual([
      "prepare-link",
      "before",
      "hold",
      "place",
      "overrides",
      "attach-link",
      "commerce.order_placed",
      "release-link",
    ]);
  });
});
