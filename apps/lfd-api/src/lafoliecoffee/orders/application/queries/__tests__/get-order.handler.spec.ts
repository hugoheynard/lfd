import type { AdminOrderBillable, AdminOrderCancellability, OrderView } from "@lfd/contracts";

import type { OrderReviews } from "../../../domain/entities/order-reviews.js";
import { OrderReviewsReader } from "../../../domain/ports/order-reviews.reader.js";
import { OrderBillableReader } from "../../../domain/ports/order-billable.reader.js";
import {
  OrderNoShowReader,
  type OrderNoShowTraces,
} from "../../../domain/ports/order-no-show.reader.js";
import {
  StaffAuthors,
  type StaffAuthorDirectory,
} from "../../../../../staff/directory/domain/staff-author-directory.js";
import { OrderNotFoundError } from "../../../domain/errors/order-errors.js";
import type {
  AdminOrderAuthor,
  AdminOrderAuthorReader,
} from "../../../domain/ports/admin-order-author.reader.js";
import { OrderAccessReader } from "../../../domain/ports/order-access.reader.js";
import type { OrderRole } from "../../../domain/ports/order-guard.reader.js";
import { OrderReader, type OwnedOrder } from "../../../domain/ports/order.reader.js";
import type { OrderEventOriginView } from "@lfd/backoffice-contracts";
import { EventOrderOrigins } from "../../../../../events/channels/commerce/index.js";
import { OrderInscriptionReader } from "../../../../../production/channels/commerce/index.js";
import type { CancellationSubject } from "../../../cancellation/domain/ports/cancellation-subject.reader.js";
import {
  cancellationSubject,
  FixedSubjects,
  ScriptedEngagements,
} from "../../../cancellation/application/commands/__tests__/cancellation-doubles.js";
import type { AccountEngagement } from "../../../domain/ports/account-order-engagement.js";
import { FixedPackingStates, previewOf } from "../../commands/__tests__/packing-state-doubles.js";
import { CancellationRule } from "../../../cancellation/application/services/cancellation-rule.js";
import { CancellationAllowanceGate } from "../../../cancellation/application/services/cancellation-allowance-gate.js";
import { FixedCancellationSettings } from "../../../cancellation/application/commands/__tests__/customer-cancellation-doubles.js";
import { orderView } from "../../handlers/__tests__/payment-failure-doubles.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { VoucherRestitution } from "../../../domain/ports/loyalty-voucher-redemption.js";
import { VoucherRestitutionPreview } from "../../../domain/ports/voucher-restitution-preview.js";
import { VoucherRestitutionRefusal } from "../../services/voucher-restitution-refusal.js";
import { AdminOrderRefundView } from "../../services/admin-order-refund-view.js";
import { AdminShortfallRefundView } from "../../services/admin-shortfall-refund-view.js";
import { RefundablePayments } from "../../services/refundable-payments.js";
import { ShortfallRefundMoneyReader } from "../../services/shortfall-refund-money.js";
import {
  AppliedProposals,
  FixedShortfallRefundSubjects,
} from "../../services/__tests__/shortfall-refund-doubles.js";
import {
  FixedCardAdoption,
  FixedCardRefundRequests,
} from "../../commands/__tests__/refund-doubles.js";
import { GetAdminOrderHandler } from "../get-admin-order.handler.js";
import type { CardIncreaseProposal } from "../../../revision/domain/entities/card-increase-proposal.js";
import { FixedProposalReader } from "../../../revision/application/commands/__tests__/card-increase-scene.js";
import { proposalAt } from "../../../revision/application/services/__tests__/card-increase-doubles.js";
import { Steps } from "../../services/__tests__/order-card-doubles.js";
import {
  OrderShortfallReader,
  type OrderShortfallReading,
} from "../../../domain/ports/order-shortfall.reader.js";
import { OrderRetailSaleReader } from "../../../domain/ports/order-retail-sale.reader.js";
import { GetAdminOrderQuery } from "../get-admin-order.query.js";
import { GetOrderHandler } from "../get-order.handler.js";
import { GetOrderQuery } from "../get-order.query.js";
import { AT_PLACEMENT } from "../../../domain/services/order-sheet.js";
import type { RevisableOrder } from "../../../revision/domain/entities/order-revision.js";
import { OrderRevisabilityReading } from "../../../revision/application/services/order-revisability-reading.js";
import {
  FixedEngagements,
  FixedRevisableOrders,
  NOW,
  placedOrder,
  revisingAt,
} from "../../../revision/application/commands/__tests__/revision-scene.js";

const VIEW: OrderView = { ...orderView(), id: "ord_1", orderNumber: "ORD-0001" };

import { ItemLimitOverrideReader } from "../../../domain/ports/item-limit-override.reader.js";
import type { ItemLimitOverride } from "../../../domain/services/item-limit-overrides.js";
import {
  OrderBackorderReader,
  type OrderBackorders,
} from "../../../backorder/domain/ports/order-backorder.reader.js";
import {
  NoOrderAdjustmentTrail,
  OrderAdjustmentTrailReader,
} from "../../../../accounting/adjustments/domain/ports/order-adjustment-trail.reader.js";
import { OrderAdjustmentsReading } from "../../../supplement/application/services/order-adjustments-reading.js";
import {
  adjustmentsReading,
  approvedProposal,
  supplementLink,
} from "../../../supplement/application/__tests__/adjustment-reading-doubles.js";
/** Lecteur doublé : rend la commande demandée (ou rien), et compte ses appels. */
function reader(owned: OwnedOrder | null): OrderReader {
  return {
    findAuthorByReference: () => Promise.resolve(null),
    findForPacking: () => Promise.reject(new Error("non utilisé")),
    listForProduction: () => Promise.resolve([]),
    listPersonal: () => Promise.resolve([]),
    findById: () => Promise.resolve(owned),
    findManyById: () => Promise.reject(new Error("non utilisé")),
  };
}

/** Garde-fou doublé, qui note s'il a été interrogé (pour le cas personnel). */
function guard(role: OrderRole | null): OrderAccessReader & { asked: boolean } {
  const spy = {
    asked: false,
    accessToOrder: () => {
      spy.asked = true;
      return Promise.resolve(role);
    },
  };
  return spy;
}

function personal(placedByUserId: string): OwnedOrder {
  return {
    stripePaymentIntentId: null,
    clientele: "public",
    entryOrigin: null,
    loyaltyVoucherId: null,
    billedCustomer: null,
    buyerPhone: null,
    revision: AT_PLACEMENT,
    view: VIEW,
    companyId: null,
    placedByUserId,
  };
}

function ofCompany(companyId: string): OwnedOrder {
  return {
    stripePaymentIntentId: null,
    clientele: "pro",
    entryOrigin: null,
    loyaltyVoucherId: null,
    billedCustomer: null,
    buyerPhone: null,
    revision: AT_PLACEMENT,
    view: VIEW,
    companyId,
    placedByUserId: "usr_someone_else",
  };
}

describe("GetOrderHandler", () => {
  it("rend une commande personnelle à celui qui l'a passée", async () => {
    const handler = new GetOrderHandler(guard(null), reader(personal("usr_1")));

    await expect(handler.execute(new GetOrderQuery("usr_1", "ord_1"))).resolves.toBe(VIEW);
  });

  it("n'interroge pas le garde-fou pour une commande personnelle", async () => {
    const spy = guard(null);
    const handler = new GetOrderHandler(spy, reader(personal("usr_1")));

    await handler.execute(new GetOrderQuery("usr_1", "ord_1"));

    expect(spy.asked).toBe(false);
  });

  it("refuse la commande personnelle d'un autre client", async () => {
    const handler = new GetOrderHandler(guard(null), reader(personal("usr_1")));

    await expect(handler.execute(new GetOrderQuery("usr_2", "ord_1"))).rejects.toBeInstanceOf(
      OrderNotFoundError,
    );
  });

  it("rend une commande d'entreprise à l'un de ses membres", async () => {
    const handler = new GetOrderHandler(guard("orders"), reader(ofCompany("cmp_1")));

    await expect(handler.execute(new GetOrderQuery("usr_1", "ord_1"))).resolves.toBe(VIEW);
  });

  it("refuse la commande d'une entreprise dont on n'est pas membre", async () => {
    const handler = new GetOrderHandler(guard(null), reader(ofCompany("cmp_1")));

    await expect(handler.execute(new GetOrderQuery("usr_1", "ord_1"))).rejects.toBeInstanceOf(
      OrderNotFoundError,
    );
  });

  it("rend le même 404 pour une commande inexistante", async () => {
    const handler = new GetOrderHandler(guard(null), reader(null));

    await expect(handler.execute(new GetOrderQuery("usr_1", "ord_x"))).rejects.toBeInstanceOf(
      OrderNotFoundError,
    );
  });
});

/** Auteur doublé : la personne et sa société, ou rien (commande inconnue). */
/** Une commande prise par le client, jamais modifiée ni annulée. */
const CUSTOMER_TRAIL: AdminOrderAuthor["trail"] = {
  placedBy: {
    kind: "customer",
    name: "Marie Durand",
    role: "owner",
    enseigne: "Hôtel du Col",
    site: null,
  },
  revisions: [],
  cancellation: null,
};

function authors(
  author: (Omit<AdminOrderAuthor, "trail"> & { readonly trail?: AdminOrderAuthor["trail"] }) | null,
): AdminOrderAuthorReader {
  return {
    authorOf: () => Promise.resolve(author === null ? null : { trail: CUSTOMER_TRAIL, ...author }),
  };
}

const CUSTOMER = {
  userId: "usr_1",
  firstName: "Léa",
  lastName: "Martin",
  email: "lea@example.test",
  phone: "0600000000",
} as const;

const COMPANY = { id: "cmp_1", raisonSociale: "Boulangerie SAS", enseigne: "Le Fournil" } as const;

/** Annuaire doublé : ne nomme que `stf_1`, et note ce qu'on lui demande. */
function directory(): StaffAuthorDirectory & { asked: (string | null)[] } {
  const spy = {
    asked: [] as (string | null)[],
    identify: (references: readonly (string | null)[]) => {
      spy.asked.push(...references);
      return Promise.resolve(
        new StaffAuthors(
          new Map([
            [
              "stf_1",
              {
                staffUserId: "stf_1",
                firstName: "Hugo",
                lastName: "H",
                role: "admin",
                roleLabel: "Admin",
                jobTitle: "",
              },
            ],
          ]),
        ),
      );
    },
  };
  return spy;
}

/** Le fournil doublé : le jour où il a inscrit la commande, ou rien. */
class FixedInscription extends OrderInscriptionReader {
  constructor(private readonly day: string | null = null) {
    super();
  }

  inscribedDayOf(): Promise<string | null> {
    return Promise.resolve(this.day);
  }
}

/** Le manque signalé doublé : celui qu'on lui donne, pour toute commande. */
class FixedShortfall extends OrderShortfallReader {
  constructor(private readonly reading: OrderShortfallReading | null) {
    super();
  }

  of(): Promise<OrderShortfallReading | null> {
    return Promise.resolve(this.reading);
  }
}

/** L'aperçu de la fidélité doublé : rend l'issue qu'on lui donne, et note le bon demandé. */
class FixedRestitutionPreview extends VoucherRestitutionPreview {
  readonly asked: string[] = [];

  constructor(private readonly restitution: VoucherRestitution) {
    super();
  }

  previewOf(voucherId: string): Promise<VoucherRestitution> {
    this.asked.push(voucherId);
    return Promise.resolve(this.restitution);
  }
}

/** Ce que l'aperçu dit en mots : la phrase du bon, ou la raison du refus. */
function said(cancellability: AdminOrderCancellability): string {
  return cancellability.cancellable
    ? (cancellability.voucher?.sentence ?? "")
    : cancellability.reason;
}

/** Une date limite sans rapport avec l'horloge du test : seule sa mise en forme est lue. */
const VOUCHER_EXPIRES = new Date(Date.UTC(2030, 10, 30, 12));

/** Aucune commande ici n'est déclarée non retirée (sa vue a sa suite). */
class NoNoShow extends OrderNoShowReader {
  override of(): Promise<OrderNoShowTraces | null> {
    return Promise.resolve(null);
  }
}

/** Aucune commande ici ne porte de registre de visas (sa vue a sa suite). */
class NoReviews extends OrderReviewsReader {
  override of(): Promise<OrderReviews | null> {
    return Promise.resolve(null);
  }
}

/** Les reliquats de la commande, fixés par le test (par défaut : aucun). */
/** Les montants facturables : ceux qu'on lui donne, `null` par défaut (pas soldée). */
class FixedBillable extends OrderBillableReader {
  constructor(private readonly billable: AdminOrderBillable | null = null) {
    super();
  }

  override of(): Promise<AdminOrderBillable | null> {
    return Promise.resolve(this.billable);
  }
}

class FixedOrderBackorders extends OrderBackorderReader {
  constructor(private readonly backorders: OrderBackorders = { backorder: null, origin: null }) {
    super();
  }

  override of(): Promise<OrderBackorders> {
    return Promise.resolve(this.backorders);
  }
}

/** L'origine d'une commande d'événement ; il note ce qu'on lui demande. */
class RecordedEventOrigins extends EventOrderOrigins {
  readonly asked: string[] = [];

  override originOf(orderId: string): Promise<OrderEventOriginView> {
    this.asked.push(orderId);
    return Promise.resolve({
      eventId: "evt_1",
      eventName: "Réveillon",
      organizerName: "Restaurant",
      purchaseOrderNumber: "BC-2026-0001",
    });
  }
}

/** Le détail staff, avec ce que l'annulation lit d'elle (par défaut : annulable). */
function adminHandler(
  owned: OwnedOrder | null,
  author: Parameters<typeof authors>[0],
  staff: StaffAuthorDirectory = directory(),
  subject: CancellationSubject | null = cancellationSubject(),
  inscribedDay: string | null = null,
  preview: VoucherRestitutionPreview = new FixedRestitutionPreview({ kind: "already" }),
  others: Readonly<Record<string, CancellationSubject>> = {},
  engagement: AccountEngagement | null = { kind: "free" },
  refunds: FixedCardRefundRequests = new FixedCardRefundRequests(),
  revisable: RevisableOrder | null = PLACED,
  shortfall: OrderShortfallReading | null = null,
  settings: FixedCancellationSettings = new FixedCancellationSettings(),
  packing: FixedPackingStates = new FixedPackingStates(),
  increase: CardIncreaseProposal | null = null,
  overrides: ItemLimitOverrideReader = new RecordedOverrides([]),
  noShows: OrderNoShowReader = new NoNoShow(),
  reviews: OrderReviewsReader = new NoReviews(),
  backorders: OrderBackorderReader = new FixedOrderBackorders(),
  billables: OrderBillableReader = new FixedBillable(),
  adjustments: OrderAdjustmentsReading = adjustmentsReading(),
  adjustmentTrail: OrderAdjustmentTrailReader = new NoOrderAdjustmentTrail(),
  retailSales: RecordedRetailSales = new RecordedRetailSales(),
  eventOrigins: EventOrderOrigins = new RecordedEventOrigins(),
): GetAdminOrderHandler {
  const subjects = new FixedSubjects(subject, others);
  const inscriptions = new FixedInscription(inscribedDay);
  const rule = new CancellationRule(new ScriptedEngagements(engagement));
  return new GetAdminOrderHandler(
    reader(owned),
    authors(author),
    staff,
    subjects,
    inscriptions,
    preview,
    new VoucherRestitutionRefusal(subjects, inscriptions, rule),
    previewOf(rule, new CancellationAllowanceGate(settings), packing),
    new AdminOrderRefundView(refunds),
    new FixedClock(VOUCHER_EXPIRES),
    new OrderRevisabilityReading(
      new FixedRevisableOrders(revisable),
      inscriptions,
      revisingAt(new FixedClock(NOW), { engagements: new FixedEngagements(engagement) }),
    ),
    new FixedShortfall(shortfall),
    new FixedProposalReader(new Steps(), increase),
    // Le reste d'un départ incomplet : aucune commande ici n'en porte (sa règle a sa suite).
    new AdminShortfallRefundView(
      new FixedShortfallRefundSubjects(null),
      new ShortfallRefundMoneyReader(
        new RefundablePayments(new FixedCardAdoption(null), new AppliedProposals(), refunds),
        refunds,
      ),
    ),
    overrides,
    noShows,
    reviews,
    backorders,
    billables,
    adjustments,
    adjustmentTrail,
    retailSales,
    eventOrigins,
  );
}

/** La commande telle que la modification la lit — par la recomposition de la scène. */
let PLACED: RevisableOrder;

beforeAll(async () => {
  PLACED = await placedOrder({ revision: 2 });
});

/** Tout ce qui sépare l'auteur des ventes, laissé à son défaut. */
const REST_BY_DEFAULT = [
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
] as const;

describe("GetAdminOrderHandler", () => {
  it.each([
    ["billed_outside", ["ord_1"]],
    ["shop_till_prepaid", []],
  ] as const)(
    "l'événement d'origine ne se demande que pour son lieu (%s)",
    async (venue, asked) => {
      const origins = new RecordedEventOrigins();
      const owned = ofCompany("cmp_1");
      const handler = adminHandler(
        { ...owned, settledOutside: { venue } },
        { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
        ...REST_BY_DEFAULT,
        undefined,
        origins,
      );

      const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

      expect(origins.asked).toEqual(asked);
      expect(view.eventOrigin?.eventName).toBe(asked.length === 0 ? undefined : "Réveillon");
    },
  );

  it("nomme l'équipe dans la trace, et garde le client tel que le lecteur le situe", async () => {
    const trail: AdminOrderAuthor["trail"] = {
      placedBy: { kind: "staff", staffId: null },
      revisions: [
        {
          at: new Date("2026-11-20T09:00:00.000Z"),
          by: {
            kind: "customer",
            name: "Luc Petit",
            role: "orders",
            enseigne: "Hôtel du Col",
            site: "Annexe",
          },
        },
      ],
      cancellation: { at: null, by: { kind: "automatic" } },
    };
    const handler = adminHandler(ofCompany("cmp_1"), {
      customer: CUSTOMER,
      company: COMPANY,
      placedByStaffId: null,
      trail,
    });

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.trail).toEqual({
      placedBy: { kind: "staff", name: null },
      revisions: [
        {
          at: "2026-11-20T09:00:00.000Z",
          by: {
            kind: "customer",
            name: "Luc Petit",
            role: "orders",
            enseigne: "Hôtel du Col",
            site: "Annexe",
          },
        },
      ],
      cancellation: { at: null, by: { kind: "automatic" } },
    });
  });

  it("rend la commande avec sa clientèle, la personne et la société, sans demander de rôle", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
    );

    await expect(handler.execute(new GetAdminOrderQuery("ord_1", false))).resolves.toEqual({
      ...VIEW,
      offer: null,
      settledOutside: null,
      clientele: "pro",
      entryOrigin: null,
      placedBy: { customer: CUSTOMER, company: COMPANY, staffName: null },
      trail: CUSTOMER_TRAIL,
      cancellability: { cancellable: true, voucher: null, refund: null },
      refundRequests: [],
      revisability: { revisable: true },
      revision: 2,
      shortfall: null,
      cardIncrease: null,
      shortfallRefund: null,
      noShow: null,
      backorder: null,
      backorderOrigin: null,
      billable: null,
      adjustments: null,
      adjustmentTrail: [],
    });
  });

  it("`documentation/commandes/reliquat/reliquat.md`, § 6.5 : sert le reliquat né de la commande et celui dont elle est issue", async () => {
    const backorder = {
      id: "bo_1",
      state: "converted",
      createdAt: "2026-11-25T08:00:00.000Z",
      origin: { orderId: "ord_1", orderNumber: "ORD-1" },
      company: { id: "cmp_1", name: "Le Comptoir" },
      buyer: { userId: "usr_1", name: "Ada Lovelace" },
      lines: [{ sku: "CRO", productName: "Croissant", quantity: 4, saleUnit: "piece" }],
      convertedOrder: { orderId: "ord_2", orderNumber: "ORD-2" },
      closedAt: "2026-11-25T09:00:00.000Z",
    } as const;
    const origin = { backorderId: "bo_0", origin: { orderId: "ord_0", orderNumber: "ORD-0" } };
    const view = await adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      // Les quatorze lectures suivantes gardent leur valeur par défaut.
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      new FixedOrderBackorders({ backorder, origin }),
    ).execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.backorder).toEqual(backorder);
    expect(view.backorderOrigin).toEqual(origin);
  });

  it("sert les montants facturables d'une commande soldée, null avant", async () => {
    const billable: AdminOrderBillable = {
      subtotalCents: 1_000,
      discountCents: 0,
      voucherDiscountCents: 0,
      deliveryFeeCents: 0,
      lateFeeCents: 0,
      vatCents: 55,
      totalCents: 1_055,
      settledOn: "2026-11-25",
    };
    const owner = { customer: CUSTOMER, company: COMPANY, placedByStaffId: null };
    const settled = await adminHandler(
      ofCompany("cmp_1"),
      owner,
      directory(),
      // Les quatorze lectures suivantes gardent leur valeur par défaut.
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      new FixedOrderBackorders(),
      new FixedBillable(billable),
    ).execute(new GetAdminOrderQuery("ord_1", false));
    const open = await adminHandler(ofCompany("cmp_1"), owner).execute(
      new GetAdminOrderQuery("ord_1", false),
    );

    expect(settled.billable).toEqual(billable);
    expect(open.billable).toBeNull();
  });

  it("un complément : son origine, son motif, et qui l'a proposé et validé, nommés en une lecture de l'annuaire", async () => {
    const staff = directory();
    const adjustments = adjustmentsReading({
      links: [supplementLink({ supplementOrderId: "ord_1", proposalId: "prop_1" })],
      approvals: [approvedProposal({ proposedByStaffId: "stf_1", approvedByStaffId: "stf_2" })],
    });
    const view = await adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      staff,
      // Les seize lectures suivantes gardent leur valeur par défaut.
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      adjustments,
    ).execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.adjustments).toEqual({
      role: "supplement",
      origin: { orderId: "origin", orderNumber: "ORD-48", receivedOn: "2026-11-28" },
      gesture: "supplement",
      recordedAt: "2026-11-30T10:00:00.000Z",
      reason: "Article en plus non saisi — deux de plus",
      approval: {
        proposedByName: "Hugo H",
        proposedAt: "2026-11-30T09:00:00.000Z",
        approvedByName: null,
        approvedAt: "2026-11-30T10:00:00.000Z",
      },
    });
    expect(staff.asked).toEqual(expect.arrayContaining(["stf_1", "stf_2"]));
  });

  it("plan S2, §2.8 : dit la hausse par carte qui attend son complément", async () => {
    const view = await adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject(),
      null,
      new FixedRestitutionPreview({ kind: "already" }),
      {},
      { kind: "free" },
      new FixedCardRefundRequests(),
      PLACED,
      null,
      new FixedCancellationSettings(),
      new FixedPackingStates(),
      proposalAt("stalled"),
    ).execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.cardIncrease).toMatchObject({ complementCents: 1_200, state: "stalled" });
  });

  it("dit le manque signalé au colisage, en vigueur — « décision attendue » (E6a)", async () => {
    const view = await adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject(),
      null,
      new FixedRestitutionPreview({ kind: "already" }),
      {},
      { kind: "free" },
      new FixedCardRefundRequests(),
      PLACED,
      {
        reportedAt: NOW,
        lines: [{ sku: "CRO", due: 12, packed: 9, saleUnit: "piece" as const }],
        decision: null,
      },
    ).execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.shortfall).toEqual({
      reportedAt: NOW.toISOString(),
      lines: [{ sku: "CRO", due: 12, packed: 9, saleUnit: "piece" as const }],
      decision: null,
    });
  });

  it("dit le client prévenu, quand et par qui, en nommant l'auteur par l'annuaire (E6d)", async () => {
    const staff = directory();
    const view = await adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      staff,
      cancellationSubject(),
      null,
      new FixedRestitutionPreview({ kind: "already" }),
      {},
      { kind: "free" },
      new FixedCardRefundRequests(),
      PLACED,
      {
        reportedAt: NOW,
        lines: [{ sku: "CRO", due: 12, packed: 9, saleUnit: "piece" as const }],
        decision: {
          decidedAt: NOW,
          remainder: "abandoned",
          customerNotice: { at: NOW, byStaffId: "stf_1" },
          decidedByStaffId: "stf_1",
          departing: [{ sku: "CRO", quantity: 9, saleUnit: "piece" as const }],
        },
      },
    ).execute(new GetAdminOrderQuery("ord_1", false));

    // Une seule lecture de l'annuaire : qui a décidé, qui a prévenu.
    expect(staff.asked).toEqual([null, "stf_1", "stf_1"]);
    expect(view.shortfall?.decision).toEqual({
      decidedAt: NOW.toISOString(),
      remainder: "abandoned",
      customerNotice: { notifiedAt: NOW.toISOString(), notifiedByName: "Hugo H" },
      departing: [{ sku: "CRO", quantity: 9, saleUnit: "piece" }],
      decidedByName: "Hugo H",
    });
  });

  it("dit ce qui part et qui l'a décidé, même sans client prévenu", async () => {
    const view = await adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject(),
      null,
      new FixedRestitutionPreview({ kind: "already" }),
      {},
      { kind: "free" },
      new FixedCardRefundRequests(),
      PLACED,
      {
        reportedAt: NOW,
        lines: [{ sku: "CRO", due: 12, packed: 9, saleUnit: "piece" as const }],
        decision: {
          decidedAt: NOW,
          remainder: "abandoned",
          customerNotice: null,
          decidedByStaffId: "stf_gone",
          departing: [{ sku: "CRO", quantity: 9, saleUnit: "piece" as const }],
        },
      },
    ).execute(new GetAdminOrderQuery("ord_1", false));

    // Une fiche que l'annuaire ne connaît plus : pas de nom inventé.
    expect(view.shortfall?.decision).toMatchObject({
      customerNotice: null,
      departing: [{ sku: "CRO", quantity: 9, saleUnit: "piece" }],
      decidedByName: null,
    });
  });

  describe("la modification par l'équipe (plan de modification, §6)", () => {
    const owner = { customer: CUSTOMER, company: COMPANY, placedByStaffId: null };

    // Depuis le plan A2 (2026-10-25), la grisaille ne vaut plus que hors du
    // compte : une commande gratuite inscrite reste refusée comme avant.
    it("une commande inscrite au fournil, hors du compte, se grise, avec la phrase du geste", async () => {
      const free = await placedOrder({ totalCents: 0 });

      const view = await adminHandler(
        ofCompany("cmp_1"),
        owner,
        directory(),
        cancellationSubject(),
        "2026-11-10",
        undefined,
        {},
        { kind: "free" },
        new FixedCardRefundRequests(),
        free,
      ).execute(new GetAdminOrderQuery("ord_1", false));

      expect(view.revisability).toEqual({
        revisable: false,
        reason: expect.stringContaining("Le fournil a déjà inscrit cette commande") as string,
      });
    });

    it("plan A2 : une commande au compte inscrite se modifie encore, en quantités seulement — l'écran le dit", async () => {
      const view = await adminHandler(
        ofCompany("cmp_1"),
        owner,
        directory(),
        cancellationSubject(),
        "2026-11-10",
      ).execute(new GetAdminOrderQuery("ord_1", false));

      expect(view.revisability).toEqual({
        revisable: true,
        quantitiesOnly: expect.stringContaining("seules les quantités") as string,
      });
    });

    it("plan S1, R12 : une commande payée par carte reste modifiable par l'équipe", async () => {
      const card = await placedOrder({ paymentStatus: "paid", stripePaymentIntentId: "pi_1" });

      const view = await adminHandler(
        ofCompany("cmp_1"),
        owner,
        directory(),
        cancellationSubject(),
        null,
        undefined,
        {},
        { kind: "free" },
        new FixedCardRefundRequests(),
        card,
      ).execute(new GetAdminOrderQuery("ord_1", false));

      // Plan S1 (R12, « l'équipe baisse librement ») : le verdict ne grise plus
      // une carte encaissée ; la hausse de l'équipe est refusée par le devis.
      expect(view.revisability).toEqual({ revisable: true });
    });
  });

  describe("ce que l'annulation fera du bon (lot C3b, C3b.7)", () => {
    const withVoucher = cancellationSubject({ loyaltyVoucherId: "bon_1" });
    const of = (restitution: VoucherRestitution, others = {}) => {
      const preview = new FixedRestitutionPreview(restitution);
      const handler = adminHandler(
        ofCompany("cmp_1"),
        { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
        directory(),
        withVoucher,
        null,
        preview,
        others,
      );
      return { preview, view: handler.execute(new GetAdminOrderQuery("ord_1", false)) };
    };

    it("rendu : la phrase dit la valeur et la date limite", async () => {
      const { preview, view } = of({
        kind: "returned",
        voucherValueCents: 1_200,
        remainderValueCents: null,
        expiresAt: VOUCHER_EXPIRES,
      });

      const { cancellability } = await view;
      expect(cancellability).toMatchObject({
        cancellable: true,
        voucher: {
          outcome: "returned",
          voucherValueCents: 1_200,
          expiresAt: VOUCHER_EXPIRES.toISOString(),
        },
      });
      expect(said(cancellability)).toMatch(
        /^Le bon de fidélité de 12,00\s€ utilisé sur cette commande sera rendu au client, valable jusqu'au 30\/11\.$/u,
      );
      expect(preview.asked).toEqual(["bon_1"]);
    });

    it("refondu : nomme le reliquat qui sera annulé", async () => {
      const { view } = of({
        kind: "merged",
        voucherValueCents: 1_200,
        remainderValueCents: 450,
        expiresAt: VOUCHER_EXPIRES,
      });

      const { cancellability } = await view;
      expect(cancellability).toMatchObject({
        cancellable: true,
        voucher: { outcome: "merged", remainderValueCents: 450 },
      });
      expect(said(cancellability)).toContain("avait laissé un reliquat de 4,50");
    });

    it("échu : dit qu'il ne sera pas rendu", async () => {
      const { view } = of({
        kind: "lapsed",
        voucherValueCents: 1_200,
        remainderValueCents: null,
        expiresAt: VOUCHER_EXPIRES,
      });

      const { cancellability } = await view;
      expect(cancellability).toMatchObject({ cancellable: true, voucher: { outcome: "lapsed" } });
      expect(said(cancellability)).toContain("il ne sera pas rendu");
    });

    it("reste engagé ailleurs : refus qui nomme l'autre commande", async () => {
      const { view } = of(
        {
          kind: "blocked",
          cause: "remainder_engaged",
          remainderValueCents: 450,
          order: { id: "ord_2", number: "C-2" },
        },
        { ord_2: cancellationSubject({ orderId: "ord_2", status: "ready" }) },
      );

      const { cancellability } = await view;
      expect(cancellability.cancellable).toBe(false);
      expect(said(cancellability)).toContain("C-2, qui ne peut plus être annulée");
    });

    it("une commande déjà refusée par sa règle ne demande rien à la fidélité", async () => {
      const preview = new FixedRestitutionPreview({ kind: "already" });
      const handler = adminHandler(
        ofCompany("cmp_1"),
        { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
        directory(),
        // Prête : refusée par sa règle (une payée s'annule depuis le lot C4).
        cancellationSubject({ loyaltyVoucherId: "bon_1", status: "ready" }),
        null,
        preview,
      );

      await handler.execute(new GetAdminOrderQuery("ord_1", false));

      expect(preview.asked).toEqual([]);
    });
  });

  it("dit pourquoi elle ne s'annule pas : le fournil l'a inscrite (C3.8)", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject(),
      "2026-10-13",
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.cancellability).toEqual({
      cancellable: false,
      reason:
        "Cette commande n'est plus annulable, elle a été inscrite au plan de production pour le 13/10.",
    });
  });

  it("lot A1.3 : réglage « prête », retrait inscrit au bac fermé — la phrase du colisage", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject({ companyId: null, fulfillmentMethod: "pickup" }),
      "2026-10-13",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      new FixedCancellationSettings({ b2cCancellableUntil: "ready" }),
      new FixedPackingStates({ ord_1: "packed" }),
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.cancellability).toEqual({
      cancellable: false,
      reason:
        "Le colisage a déjà fermé le bac de cette commande : elle est prête et ne s'annule plus. Voyez avec le colisage.",
    });
  });

  it("lot A1.3 : réglage « prête », retrait inscrit au bac ouvert — annulable", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject({ companyId: null, fulfillmentMethod: "pickup" }),
      "2026-10-13",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      new FixedCancellationSettings({ b2cCancellableUntil: "ready" }),
      new FixedPackingStates(),
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.cancellability.cancellable).toBe(true);
  });

  it("payée par carte : annulable, et la confirmation dit le montant rendu (lot C4, C4.9)", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject({
        paymentStatus: "paid",
        refunds: { refundableCents: 2_340, inFlightCents: 0 },
      }),
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.cancellability).toMatchObject({
      cancellable: true,
      voucher: null,
      refund: { amountCents: 2_340 },
    });
    expect(view.cancellability.cancellable && view.cancellability.refund?.sentence).toMatch(
      /^Le client sera remboursé de 23,40\s€ sur sa carte/u,
    );
  });

  it("déjà rendue en entier depuis Stripe : annulable, rien ne partira (lot C4)", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject({ paymentStatus: "refunded" }),
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.cancellability).toMatchObject({
      cancellable: true,
      refund: {
        amountCents: 0,
        sentence: "Le paiement a déjà été remboursé en entier depuis Stripe : rien ne partira.",
      },
    });
  });

  it("un remboursement en vol refuse, avec son montant (lot C4)", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject({
        paymentStatus: "paid",
        refunds: { refundableCents: 2_340, inFlightCents: 500 },
      }),
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.cancellability).toMatchObject({ cancellable: false });
    expect(said(view.cancellability)).toContain("est en cours chez Stripe");
  });

  it("au compte, dit l'engagement comptable par la même phrase que le geste (lot C5)", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject({ paymentStatus: "not_required", stripePaymentIntentId: null }),
      null,
      undefined,
      {},
      { kind: "settled_otherwise" },
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.cancellability).toEqual({
      cancellable: false,
      reason:
        "Cette commande a été réglée hors prélèvement. L'annulation avec remboursement n'existe pas encore : voyez avec la comptabilité.",
    });
  });

  it("au compte, rien d'engagé ni d'inscrit : annulable", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
      directory(),
      cancellationSubject({ paymentStatus: "not_required", stripePaymentIntentId: null }),
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.cancellability).toEqual({ cancellable: true, voucher: null, refund: null });
  });

  it("rend aussi une commande personnelle, qu'aucun mur d'entreprise ne couvre", async () => {
    const handler = adminHandler(
      personal("usr_1"),
      { customer: CUSTOMER, company: null, placedByStaffId: null },
      directory(),
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.clientele).toBe("public");
    expect(view.placedBy.company).toBeNull();
  });

  it("nomme le membre de l'équipe qui l'a saisie, par l'annuaire staff", async () => {
    const staff = directory();
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: "stf_1" },
      staff,
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(staff.asked).toEqual(["stf_1"]);
    expect(view.placedBy.staffName).toBe("Hugo H");
  });

  it("n'invente pas de nom quand l'annuaire ne connaît plus le membre", async () => {
    const handler = adminHandler(
      ofCompany("cmp_1"),
      { customer: CUSTOMER, company: COMPANY, placedByStaffId: "stf_parti" },
      directory(),
    );

    const view = await handler.execute(new GetAdminOrderQuery("ord_1", false));

    expect(view.placedBy.staffName).toBeNull();
  });

  it("lève le même 404 sur une commande inexistante", async () => {
    const handler = adminHandler(null, null, directory(), null);

    await expect(handler.execute(new GetAdminOrderQuery("ord_x", false))).rejects.toBeInstanceOf(
      OrderNotFoundError,
    );
  });

  describe("le reçu d'une vente à un particulier", () => {
    function withSales(owned: OwnedOrder, retailSales: RecordedRetailSales) {
      return adminHandler(
        owned,
        { customer: CUSTOMER, company: null, placedByStaffId: null },
        ...REST_BY_DEFAULT,
        retailSales,
      );
    }
    const query = new GetAdminOrderQuery("ord_1", false);

    it("se dit pour la commande d'un particulier, vente enregistrée ou non", async () => {
      const owned = { ...personal("usr_1"), clientele: "public" as const };
      const sold = await withSales(owned, new RecordedRetailSales(["ord_1"])).execute(query);
      const waiting = await withSales(owned, new RecordedRetailSales()).execute(query);
      expect([sold.receiptAvailable, waiting.receiptAvailable]).toEqual([true, false]);
    });

    it("se tait pour un pro, sans même chercher la vente", async () => {
      const sales = new RecordedRetailSales(["ord_1"]);
      const view = await withSales(ofCompany("cmp_1"), sales).execute(query);
      expect("receiptAvailable" in view).toBe(false);
      expect(sales.asked).toEqual([]);
    });
  });

  describe("les limites de produit passées", () => {
    const PASSED: ItemLimitOverride = {
      id: "ovr_1",
      orderId: "ord_1",
      sku: "LEV-001",
      staffUserId: "stf_1",
      reason: "Le client l'a demandé au salon",
      serviceDay: "2030-11-30",
      daysBefore: 2,
      time: "12:00",
      limitAt: VOUCHER_EXPIRES,
      origin: "placement",
      createdAt: VOUCHER_EXPIRES,
    };

    function withOverrides(overrides: RecordedOverrides): GetAdminOrderHandler {
      return adminHandler(
        ofCompany("cmp_1"),
        { customer: CUSTOMER, company: COMPANY, placedByStaffId: null },
        directory(),
        cancellationSubject(),
        null,
        new FixedRestitutionPreview({ kind: "already" }),
        {},
        { kind: "free" },
        new FixedCardRefundRequests(),
        PLACED,
        null,
        new FixedCancellationSettings(),
        new FixedPackingStates(),
        null,
        overrides,
      );
    }

    it("les rend à qui a le droit de les lire", async () => {
      const view = await withOverrides(new RecordedOverrides([PASSED])).execute(
        new GetAdminOrderQuery("ord_1", true),
      );
      expect(view.itemLimitOverrides).toEqual([
        {
          sku: "LEV-001",
          staffUserId: "stf_1",
          staffName: "Hugo H",
          reason: "Le client l'a demandé au salon",
          daysBefore: 2,
          time: "12:00",
          limitAt: VOUCHER_EXPIRES.toISOString(),
          origin: "placement",
          recordedAt: VOUCHER_EXPIRES.toISOString(),
        },
      ]);
    });

    it("ne les lit même pas sans le droit, et la vue n'en porte pas la clé", async () => {
      const overrides = new RecordedOverrides([PASSED]);
      const view = await withOverrides(overrides).execute(new GetAdminOrderQuery("ord_1", false));
      expect("itemLimitOverrides" in view).toBe(false);
      expect(overrides.readFor).toEqual([]);
    });
  });
});

/** Les dépassements d'une commande, et les commandes pour lesquelles on les a lus. */
class RecordedOverrides extends ItemLimitOverrideReader {
  readonly readFor: string[] = [];

  constructor(private readonly overrides: readonly ItemLimitOverride[]) {
    super();
  }

  forOrder(orderId: string): Promise<readonly ItemLimitOverride[]> {
    this.readFor.push(orderId);
    return Promise.resolve(this.overrides.filter((override) => override.orderId === orderId));
  }
}

/** Les commandes dont la vente est enregistrée, et celles qu'on a demandées. */
class RecordedRetailSales extends OrderRetailSaleReader {
  readonly asked: string[] = [];

  constructor(private readonly recorded: readonly string[] = []) {
    super();
  }

  hasRetailSale(orderId: string): Promise<boolean> {
    this.asked.push(orderId);
    return Promise.resolve(this.recorded.includes(orderId));
  }
}
