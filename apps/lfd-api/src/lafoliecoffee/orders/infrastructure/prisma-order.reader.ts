import {
  type BillingAddressPayload,
  type BudgetCommitmentView,
  billingAddressPayloadSchema,
  type CartAdjustment,
  cartAdjustmentSchema,
  type DeliveryVatMode,
  deliveryVatModeSchema,
  type DiscountLabelView,
  type FulfillmentMethod,
  type LateFeeAdjustment,
  lateFeeAdjustmentSchema,
  type OrderClientele,
  type OrderLineView,
  type OrderStatus,
  type OrderView,
  type PaymentStatus,
  type RecurringDeltas,
  recurringDeltasSchema,
} from "@lfd/contracts";
import type { OrderOfferReason } from "../domain/value-objects/order-offer.js";
import { offerReasonOfRow } from "./order-offer.columns.js";
import { outsideSettlementOf } from "./outside-settlement.view.js";
import { orderPretaxCents } from "@lfd/money";
import { Injectable } from "@nestjs/common";
import { z } from "zod";

import {
  PaymentStatus as PaymentStatusValue,
  type Prisma,
} from "../../../platform/database/client/client.js";
import {
  isMovedToNote,
  MOVED_TO_NOTE_SELECT,
  NOT_MOVED_TO_NOTE,
} from "../supplement/infrastructure/moved-gesture-order.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { contactOf, pickupLabelOf, type HolderSide } from "./atelier-sheet-parts.js";
import {
  NO_REFUNDS,
  OrderCardRefundReadings,
  type OrderRefundsReading,
} from "./order-card-refund-readings.js";
import {
  OrderSeparateInvoiceReadings,
  type SeparateInvoiceMention,
} from "./order-separate-invoice-readings.js";
import { fulfillmentOf } from "./order-fulfillment.parse.js";
import { type NamedAccount, subAccountNameOf } from "../domain/services/sub-account-name.js";
import { billedCustomerOf } from "./order-sheet-customer.js";
import { orderGiftsOf } from "../application/services/order-gift-view.js";
import { clienteleOf } from "../domain/entities/order-fulfillment.js";
import { preparedLinesOf } from "../domain/services/prepared-lines.js";
import type { OrderGiftLine } from "../domain/value-objects/gift-line.js";
import {
  giftOfRow,
  ORDER_GIFT_SELECT,
  PREPARED_GIFT_SELECT,
  preparedGiftOf,
  type OrderGiftRow,
  type PreparedGiftRow,
} from "./order-gift.columns.js";
import { siteIdOf } from "./pickup-site.parse.js";
import {
  ORDER_LINE_OPTIONS_SELECT,
  orderLineSaleUnitOf,
  parseAllergens,
  parseTrace,
  type OrderLineOptionRow,
  type OrderLineRow,
} from "./order-line-row.js";
import { productionWhere } from "./plan-filter.js";
import type { ProductionBatchSheet } from "@lfd/backoffice-contracts";
import {
  PRODUCTION_BATCH_SHEET_EXTRAS_SELECT,
  productionBatchSheetExtrasOf,
  type ProductionBatchSheetExtrasRow,
} from "./production-batch-sheet-extras.js";

/** Une ligne de la vue, et ses options figées. */
type ViewedLineRow = OrderLineRow & {
  readonly options: readonly OrderLineOptionRow[];
  readonly giftOfferId: string | null;
};
import {
  OrderReader,
  type OrderAuthor,
  type OwnedOrder,
  type PackingOrder,
} from "../domain/ports/order.reader.js";
import { vatSharesSchema, type VatShareView } from "@lfd/contracts";

import { orderEntryOriginOf, orderOriginOf } from "../domain/services/order-origin.js";
import { pickupDiscountBaseOf } from "../domain/services/pickup-discount-base.js";
import { offerMarkOf, settlementRegimeOf } from "../domain/services/settlement-regime.js";
import type { IntendedSettlement } from "../domain/value-objects/intended-settlement.js";
import type { SettlementVenue as SettlementVenueColumn } from "../../../platform/database/client/client.js";
import { ORDER_TTC_TERMS_SELECT, orderTtcTermsFieldOf } from "./order-ttc-terms.columns.js";
import {
  ORDER_DISCOUNT_AMOUNTS_SELECT,
  orderDiscountsFieldOf,
  type OrderDiscountAmountRow,
} from "./order-discount-amounts.columns.js";
import {
  FREE_DELIVERY_SELECT,
  orderFreeDeliveryFieldOf,
  type FreeDeliveryRow,
} from "./free-delivery.columns.js";

/** Une commande telle que Prisma la sélectionne. */
export interface OrderRow extends FreeDeliveryRow {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  readonly paymentStatus: PaymentStatus;
  readonly settlementVenue: SettlementVenueColumn | null;
  readonly intendedSettlement: IntendedSettlement | null;
  readonly requestedDeliveryDate: Date | null;
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly deliveryAddressId: string | null;
  readonly deliveryAddressSnapshot: Prisma.JsonValue | null;
  readonly pickupAddress: Prisma.JsonValue | null;
  readonly fulfillment: Prisma.JsonValue | null;
  readonly note: string;
  readonly budgetCommitmentNumber: string | null;
  readonly budgetCommitmentServiceCode: string | null;
  readonly externalOrderNumber: string | null;
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly discountAdjustment: Prisma.JsonValue | null;
  readonly discountLabel: Prisma.JsonValue | null;
  readonly voucherDiscountCents: number;
  readonly discountTtcCents: number | null;
  readonly voucherTtcCents: number | null;
  readonly deliveryFeeTtcCents: number | null;
  readonly ttcByRate: Prisma.JsonValue;
  readonly deliveryFeeAdjustment: Prisma.JsonValue | null;
  readonly deliveryFeeCents: number;
  readonly lateFeeCents: number;
  readonly lateFeeAdjustment: Prisma.JsonValue | null;
  readonly deliveryVatMode: string | null;
  readonly vatCents: number;
  readonly vatShares: Prisma.JsonValue | null;
  readonly totalCents: number;
  readonly currency: string;
  readonly companyId: string | null;
  readonly company: { readonly raisonSociale: string } | null;
  readonly placedBy: {
    readonly firstName: string;
    readonly lastName: string;
    readonly email: string;
  };
  readonly fromSubscriptionId: string | null;
  readonly placedByStaffId: string | null;
  readonly recurringDeltas: Prisma.JsonValue | null;
  readonly handoverToken: string | null;
  readonly confirmedAt: Date | null;
  readonly readyAt: Date | null;
  readonly handedOverAt: Date | null;
  readonly createdAt: Date;
  readonly lines: readonly ViewedLineRow[];
  /** Le cadeau rangé à part ; absent ou `null` : aucun, ou une ligne marquée de `lines`. */
  readonly gift?: OrderGiftRow | null;
  /** Les remises de panier actives, dans l'ordre des rangs (lot M6). */
  readonly discounts: readonly OrderDiscountAmountRow[];
  readonly offerNature: string | null;
}

/** Colonnes d'une commande à lire (partagées entreprise / personnel). */
export const ORDER_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  paymentStatus: true,
  settlementVenue: true,
  intendedSettlement: true,
  offerNature: true,
  requestedDeliveryDate: true,
  fulfillmentMethod: true,
  deliveryAddressId: true,
  deliveryAddressSnapshot: true,
  pickupAddress: true,
  fulfillment: true,
  note: true,
  budgetCommitmentNumber: true,
  budgetCommitmentServiceCode: true,
  externalOrderNumber: true,
  // La facture à part et son payeur (`OrderSeparateInvoiceReadings`).
  separateInvoiceOrderId: true,
  billedCompanyId: true,
  subtotalCents: true,
  discountCents: true,
  discountAdjustment: true,
  discountLabel: true,
  voucherDiscountCents: true,
  ...ORDER_TTC_TERMS_SELECT,
  deliveryFeeCents: true,
  deliveryFeeAdjustment: true,
  ...FREE_DELIVERY_SELECT,
  lateFeeCents: true,
  lateFeeAdjustment: true,
  deliveryVatMode: true,
  vatCents: true,
  vatShares: true,
  totalCents: true,
  currency: true,
  // De quoi NOMMER le client : le bon de commande le porte depuis le
  // 2026-09-07, et une feuille sans destinataire ne se classe pas.
  company: { select: { raisonSociale: true } },
  placedBy: { select: { firstName: true, lastName: true, email: true } },
  companyId: true,
  fromSubscriptionId: true,
  placedByStaffId: true,
  recurringDeltas: true,
  handoverToken: true,
  confirmedAt: true,
  readyAt: true,
  handedOverAt: true,
  createdAt: true,
  lines: {
    select: {
      sku: true,
      productNameSnapshot: true,
      unitPriceMillicents: true,
      vatRate: true,
      quantity: true,
      saleUnit: true,
      lineTotalCents: true,
      unitPriceTtcCents: true,
      lineTotalTtcCents: true,
      basePriceMillicents: true,
      pricingSteps: true,
      pricingFloored: true,
      pricingClampedToZero: true,
      pricingFloor: true,
      pricingCommitment: true,
      pricingRejected: true,
      pricingGesture: true,
      allergens: true,
      pickupDiscountEligible: true,
      // La marque d'une ligne offerte (`plan-cadeaux-de-commande.md`, C3).
      giftOfferId: true,
      // Les options figées de la ligne (`plan-options-de-commande.md`, § 3.3).
      options: ORDER_LINE_OPTIONS_SELECT,
    },
  },
  gift: ORDER_GIFT_SELECT,
  // Les remises de panier actives (lot M6), lues avec leur repli sur les colonnes.
  discounts: ORDER_DISCOUNT_AMOUNTS_SELECT,
  // Les remboursements ne sont plus une relation (plan M2, lot P1.c) : ils se
  // lisent au bloc `card-payment`, par lot (`OrderCardRefundReadings`).
} as const;

/**
 * **Ce que le client voit de ses commandes** (plan
 * `documentation/commandes/reglement/commande-carte-reglee.md`, §2.1, §4.3) : une
 * commande annulée sans avoir été payée n'en est pas une. Seule la carte
 * connaît `pending` et `failed` (`settlement-regime.ts`) : la condition ne
 * retire donc ni une commande au compte, ni une gratuite, ni une remboursée.
 *
 * 🔴 **Resserré le 2026-10-09** (Hugo : « je ne veux plus voir une commande non
 * réglée dans le suivi ou la table ») : une commande carte non réglée n'apparaît
 * plus du tout, même encore `placed`. Elle se règle depuis la page de règlement
 * où mène la passation ; le panier, gardé jusqu'au paiement, permet de la
 * repasser, et la nouvelle remplace l'ancienne (`replace-unsettled-shop-orders`).
 */
export const CUSTOMER_VISIBLE = {
  paymentStatus: { notIn: [PaymentStatusValue.pending, PaymentStatusValue.failed] },
  // Un geste commercial ramené sur le bon de sa commande : le client n'a rien annulé.
  ...NOT_MOVED_TO_NOTE,
} satisfies Prisma.OrderWhereInput;

/** La commande et son propriétaire : la sélection commune de `findById` et `findManyById`. */
const OWNED_ORDER_SELECT = {
  ...ORDER_SELECT,
  ...MOVED_TO_NOTE_SELECT,
  companyId: true,
  placedByUserId: true,
  stripePaymentIntentId: true,
  offerNature: true,
  offerNote: true,
  offerNotifiesCustomer: true,
  clientele: true,
  entryOrigin: true,
  entryShortcut: true,
  // `settlementVenue` est déjà dans la sélection commune.
  thirdPartyAppName: true,
  thirdPartyOrderReference: true,
  loyaltyVoucherId: true,
  revision: true,
  revisedAt: true,
  billedCompany: { select: { raisonSociale: true } },
  // Élargit la sélection commune : le bon nomme le site par son enseigne.
  company: {
    select: {
      raisonSociale: true,
      enseigne: true,
      parentCompany: { select: { raisonSociale: true, enseigne: true } },
    },
  },
  // Élargit aussi l'acheteur : le bon public imprime son téléphone.
  placedBy: { select: { firstName: true, lastName: true, email: true, phone: true } },
} as const satisfies Prisma.OrderSelect;

type OwnedOrderRow = Prisma.OrderGetPayload<{ select: typeof OWNED_ORDER_SELECT }>;

/** Une ligne lue par {@link OWNED_ORDER_SELECT}, rendue au port. */
function ownedOrderOf(
  row: OwnedOrderRow,
  reading: OrderRefundsReading,
  separateInvoice: SeparateInvoiceMention | undefined,
): OwnedOrder {
  return {
    view: toOrderView(row, reading, separateInvoice),
    companyId: row.companyId,
    placedByUserId: row.placedByUserId,
    ...(isMovedToNote(row) ? { movedToNote: true } : {}),
    stripePaymentIntentId: row.stripePaymentIntentId,
    // Une commande payée prévient toujours ; une offerte, si l'équipe l'a choisi.
    customerNotified: row.offerNature === null || row.offerNotifiesCustomer === true,
    settlementVenue: row.settlementVenue,
    settledOutside: outsideSettlementOf(row),
    ...offerOfRow(row),
    clientele: row.clientele,
    entryOrigin: orderEntryOriginOf(row),
    loyaltyVoucherId: row.loyaltyVoucherId,
    billedCustomer: billedCustomerOf(row),
    buyerPhone: row.placedBy.phone.trim() === "" ? null : row.placedBy.phone,
    revision: { revision: row.revision, revisedAt: row.revisedAt?.toISOString() ?? null },
  };
}

/** Lecture des commandes (entreprise ou personnel), la plus récente en tête. */
@Injectable()
export class PrismaOrderReader extends OrderReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly refunds: OrderCardRefundReadings,
    private readonly separateInvoices: OrderSeparateInvoiceReadings,
  ) {
    super();
  }

  async listPersonal(userId: string): Promise<readonly OrderView[]> {
    const rows = await this.prisma.order.findMany({
      // Personnel = passée par ce client ET sans entreprise (le mur).
      where: { placedByUserId: userId, companyId: null, ...CUSTOMER_VISIBLE },
      orderBy: { createdAt: "desc" },
      select: ORDER_SELECT,
    });
    const readings = await this.refunds.readingsOf(rows.map((row) => row.id));
    // Jamais de facture à part : une commande sans société n'est pas au compte.
    return rows.map((row) => toOrderView(row, readings.get(row.id) ?? NO_REFUNDS));
  }

  async findById(orderId: string): Promise<OwnedOrder | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: OWNED_ORDER_SELECT,
    });
    if (row === null) {
      return null;
    }
    const readings = await this.refunds.readingsOf([row.id]);
    const separate = await this.separateInvoices.readingsOf([row]);
    return ownedOrderOf(row, readings.get(row.id) ?? NO_REFUNDS, separate.get(row.id));
  }

  /**
   * Un nombre fixe de requêtes quel que soit le nombre de commandes (la
   * sélection, les remboursements, puis les factures à part s'il y en a) : le
   * gardien des versions du bon en compose des dizaines dans la transaction de
   * l'arrêt du plan.
   */
  override async findManyById(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, OwnedOrder>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: OWNED_ORDER_SELECT,
    });
    const readings = await this.refunds.readingsOf(rows.map((row) => row.id));
    const separate = await this.separateInvoices.readingsOf(rows);
    return new Map(
      rows.map((row) => [
        row.id,
        ownedOrderOf(row, readings.get(row.id) ?? NO_REFUNDS, separate.get(row.id)),
      ]),
    );
  }

  async findAuthorByReference(reference: string): Promise<OrderAuthor | null> {
    const row = await this.prisma.order.findUnique({
      where: { orderNumber: reference },
      select: { id: true, orderNumber: true, placedByUserId: true },
    });
    return row === null
      ? null
      : { orderId: row.id, orderNumber: row.orderNumber, placedByUserId: row.placedByUserId };
  }

  async findForPacking(reference: string): Promise<PackingOrder | null> {
    const row = await this.prisma.order.findUnique({
      where: { orderNumber: reference },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        requestedDeliveryDate: true,
        readyAt: true,
        readyBy: true,
        companyId: true,
        placedByUserId: true,
        company: { select: { raisonSociale: true } },
        placedBy: { select: { email: true, firstName: true, lastName: true } },
        lines: { select: { sku: true, productNameSnapshot: true, quantity: true, saleUnit: true } },
        gift: PREPARED_GIFT_SELECT,
      },
    });
    if (row === null) {
      return null;
    }
    return {
      orderId: row.id,
      orderNumber: row.orderNumber,
      placedByUserId: row.placedByUserId,
      customerLabel: customerLabelOf(row),
      requestedDeliveryDate: row.requestedDeliveryDate,
      status: row.status,
      readyAt: row.readyAt,
      readyBy: row.readyBy,
      lines: preparedLinesOf(row.lines, preparedGiftOf(row.gift)).map((line) => ({
        sku: line.sku,
        productName: line.productNameSnapshot,
        quantity: line.quantity,
        saleUnit: orderLineSaleUnitOf(line.sku, line.saleUnit),
      })),
    };
  }

  /**
   * Le lot d'une journée. La colonne est `@db.Date` : **égalité stricte** sur le
   * jour, pas d'intervalle à composer, et l'index posé sur elle sert.
   */
  async listForProduction(date: string): Promise<readonly ProductionBatchSheet[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        requestedDeliveryDate: new Date(`${date}T00:00:00.000Z`),
        // 🔴 **La CINQUIÈME surface de production** (2026-09-17). Les quatre
        // autres lisaient `planWhere` ; celle-ci écartait les seules annulées et
        // imprimait donc des bons que le compte à produire avait refusés.
        //
        // Son statut reste le sien — `productionWhere` et non `planWhere` — et
        // c'est délibéré : une commande déjà prête ou déjà remise RESTE dans son
        // lot, sans quoi la pile maigrirait entre deux tirages et la numérotation
        // « fiche 3/14 » cesserait de désigner la même feuille.
        status: { notIn: ["cancelled", "draft"] },
        // Un brouillon n'existe pas encore : la file du comptoir l'écarte déjà
        // (« n'affiche PAS un brouillon — il n'attend personne »), le fournil
        // n'a pas de raison d'en fabriquer le contenu.
        // Ni une commande prise sur la vitrine : elle n'a pas de bon à
        // imprimer, sa marchandise est déjà en vitrine (plan du jour J, §9.3).
        ...productionWhere(),
      },
      orderBy: { orderNumber: "asc" },
      select: {
        id: true,
        orderNumber: true,
        // `created_at` EST la date de passation — le schéma le dit en commentaire
        // sur la colonne. Il n'existe pas de `placed_at`.
        createdAt: true,
        // La révision du bon (plan de modification, M1) : son numéro et son instant.
        revision: true,
        revisedAt: true,
        fulfillmentMethod: true,
        pickupAddress: true,
        deliveryAddressSnapshot: true,
        note: true,
        externalOrderNumber: true,
        fromSubscriptionId: true,
        placedByStaffId: true,
        // L'acheminement CONVENU, figé à la passation. C'est lui qui dit le
        // contact, l'heure et la signature — plus le carnet d'adresses, dont la
        // lecture faisait changer un bon déjà imprimé quand un réglage bougeait.
        fulfillment: true,
        company: {
          select: {
            raisonSociale: true,
            enseigne: true,
            parentCompany: { select: { raisonSociale: true, enseigne: true } },
            // Le détenteur : le repli quand rien n'a été convenu. Une seule
            // ligne attendue — un compte a au plus un `owner`.
            memberships: {
              where: { role: "owner" },
              take: 1,
              select: { user: { select: { firstName: true, lastName: true, phone: true } } },
            },
          },
        },
        placedBy: { select: { email: true, firstName: true, lastName: true, phone: true } },
        lines: { select: { sku: true, productNameSnapshot: true, quantity: true, saleUnit: true } },
        gift: PREPARED_GIFT_SELECT,
        // Le téléphone, le règlement et la clientèle du tableau des retraits.
        ...PRODUCTION_BATCH_SHEET_EXTRAS_SELECT,
      },
    });
    return rows.map((row) => this.toSheet(row, date));
  }

  /** Une ligne de commande → une fiche. Extrait pour tenir la limite de lignes. */
  /**
   * Une commande → **le bon de commande d'audience `atelier`**.
   *
   * C'est le seul endroit qui sait composer cette feuille en entier : la
   * projection pure (`atelierSheetOf`) travaille sur une `OrderView`, qui ne
   * porte ni le nom du client, ni le point de retrait nommé, ni le détenteur du
   * compte sur lequel le contact se replie. Trois choses que le fournil lit en
   * premier — d'où la composition ici, avec les jointures sous la main.
   */
  private toSheet(row: ProductionRow, date: string): ProductionBatchSheet {
    const agreed = fulfillmentOf(row.fulfillment);
    const contact = contactOf(agreed, row.company);
    return {
      ...productionBatchSheetExtrasOf(row, contact, row.pickupAddress),
      orderId: row.id,
      reference: row.orderNumber,
      audience: "atelier",
      customer: {
        tradeName: subAccountNameOf(row.company) ?? row.company?.enseigne ?? "",
        legalName: customerLabelOf(row),
      },
      placedAt: row.createdAt.toISOString(),
      requestedFor: date,
      fulfillment: {
        method: row.fulfillmentMethod,
        address:
          row.fulfillmentMethod === "delivery"
            ? parseAddress(row.deliveryAddressSnapshot)
            : parseAddress(row.pickupAddress),
        pickupLabel: pickupLabelOf(parseAddress(row.pickupAddress)),
        window: agreed.window.value,
        contact,
        signatureRequired: agreed.signatureRequired.value,
      },
      note: row.note,
      origin: orderOriginOf(row),
      // L'instant de la RÉVISION, pas du tirage : deux impressions de la même
      // journée doivent porter la même date, sinon deux piles du même jour
      // paraissent dire deux choses.
      issuedAt: (row.revisedAt ?? row.createdAt).toISOString(),
      revision: row.revision,
      externalOrderNumber: row.externalOrderNumber,
      lines: preparedLinesOf(row.lines, preparedGiftOf(row.gift)).map((line) => ({
        sku: line.sku,
        productName: line.productNameSnapshot,
        quantity: line.quantity,
        // Absent à la pièce : la feuille d'une commande à la pièce ne change pas (P3).
        ...(orderLineSaleUnitOf(line.sku, line.saleUnit) === "weight"
          ? { saleUnit: "weight" as const }
          : {}),
      })),
    };
  }
}

/** Ce que Prisma rend pour une fiche de production. */
interface ProductionRow extends ProductionBatchSheetExtrasRow {
  readonly id: string;
  readonly orderNumber: string;
  readonly createdAt: Date;
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly pickupAddress: Prisma.JsonValue | null;
  readonly deliveryAddressSnapshot: Prisma.JsonValue | null;
  readonly note: string;
  readonly externalOrderNumber: string | null;
  readonly fromSubscriptionId: string | null;
  readonly placedByStaffId: string | null;
  readonly revision: number;
  readonly revisedAt: Date | null;
  readonly fulfillment: Prisma.JsonValue | null;
  readonly company: (HolderSide & NamedAccount) | null;
  readonly placedBy: {
    readonly email: string;
    readonly firstName: string;
    readonly lastName: string;
    readonly phone: string;
  };
  readonly lines: readonly {
    readonly sku: string;
    readonly productNameSnapshot: string;
    readonly quantity: number;
    readonly saleUnit: string;
  }[];
  readonly gift: PreparedGiftRow | null;
}

/** Les deux jointures qui suffisent à nommer un client — rien de plus. */
interface NameableRow {
  readonly company: { readonly raisonSociale: string } | null;
  readonly placedBy: {
    readonly email: string;
    readonly firstName: string;
    readonly lastName: string;
  };
}

/**
 * Qui a commandé, en clair. La société prime quand il y en a une ; sinon la
 * personne, par son nom si on le connaît et par son e-mail sinon — jamais un
 * identifiant technique, qui ne dit rien au téléphone ni au comptoir.
 */
function customerLabelOf(row: NameableRow): string {
  if (row.company !== null && row.company.raisonSociale !== "") {
    return row.company.raisonSociale;
  }
  const fullName = `${row.placedBy.firstName} ${row.placedBy.lastName}`.trim();
  return fullName === "" ? row.placedBy.email : fullName;
}

/**
 * Le JSON figé → la ventilation de TVA, ou `null`.
 *
 * Validé et non casté, pour la raison qui vaut déjà pour la remise : les
 * commandes antérieures à la colonne n'en portent pas, et un JSON d'une autre
 * forme ne doit pas remonter en vue. `null` se rend alors par une seule ligne
 * « dont TVA » — ce qui est vrai — plutôt que par un détail refabriqué.
 */
function parseVatShares(value: Prisma.JsonValue | null): readonly VatShareView[] | null {
  const parsed = vatSharesSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Une date `@db.Date` → `YYYY-MM-DD`, ou `null`. */
function toIsoDate(date: Date | null): string | null {
  return date === null ? null : date.toISOString().slice(0, 10);
}

/** Valide un snapshot d'adresse postale figée (retrait ou coursier), ou `null`. */
function parseAddress(value: Prisma.JsonValue | null): BillingAddressPayload | null {
  return value === null ? null : billingAddressPayloadSchema.parse(value);
}

/**
 * La ligne → la vue. Les remboursements viennent du bloc `card-payment` (plan
 * M2, lot P1.c), lus par lot à côté de la ligne.
 */
/** L'engagement budgétaire, absent de la vue quand la commande n'en porte pas (P2). */
function budgetCommitmentFieldOf(
  number: string | null,
  serviceCode: string | null,
): { budgetCommitment?: BudgetCommitmentView } {
  return number === null && serviceCode === null
    ? {}
    : { budgetCommitment: { number: number ?? "", serviceCode: serviceCode ?? "" } };
}

export function toOrderView(
  row: OrderRow,
  refunds: OrderRefundsReading,
  separateInvoice?: SeparateInvoiceMention,
): OrderView {
  const settlement = settlementRegimeOf(
    row.paymentStatus,
    row.totalCents,
    row.settlementVenue,
    offerMarkOf(row.offerNature),
    row.intendedSettlement,
  );
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    status: row.status,
    paymentStatus: row.paymentStatus,
    settlement,
    requestedDeliveryDate: toIsoDate(row.requestedDeliveryDate),
    fulfillmentMethod: row.fulfillmentMethod,
    deliveryAddressId: row.deliveryAddressId,
    deliveryAddress: parseAddress(row.deliveryAddressSnapshot),
    pickupAddress: parseAddress(row.pickupAddress),
    // Le point est l'id du site figé avec son adresse (lot S2) — `null` en
    // livraison et avant le lot, jamais rapproché par l'adresse.
    pickupAddressId: siteIdOf(row.pickupAddress),
    fulfillment: fulfillmentOf(row.fulfillment),
    note: row.note,
    ...budgetCommitmentFieldOf(row.budgetCommitmentNumber, row.budgetCommitmentServiceCode),
    ...(row.externalOrderNumber === null ? {} : { externalOrderNumber: row.externalOrderNumber }),
    // Seule une commande au compte part sur une facture de période.
    ...(settlement === "account" && separateInvoice !== undefined ? { separateInvoice } : {}),
    subtotalCents: row.subtotalCents,
    discountCents: row.discountCents,
    discountAdjustment: parseAdjustment(row.discountAdjustment),
    ...discountLabelFieldOf(row.discountLabel),
    ...orderDiscountsFieldOf(row),
    ...pickupDiscountBaseFieldOf(row),
    voucherDiscountCents: row.voucherDiscountCents,
    ...orderTtcTermsFieldOf(row),
    // Même indulgence, même barrière : un barème illisible rend `null` — la
    // facture perd le libellé de ses frais, pas son montant.
    deliveryFeeAdjustment: parseAdjustment(row.deliveryFeeAdjustment),
    deliveryFeeCents: row.deliveryFeeCents,
    // Affichée, pas comptable : le frais facturé reste `deliveryFeeCents`.
    ...orderFreeDeliveryFieldOf(row.id, row),
    lateFeeCents: row.lateFeeCents,
    lateFeeAdjustment: parseLateFee(row.lateFeeAdjustment),
    deliveryVatMode: parseDeliveryVatMode(row.deliveryVatMode),
    vatCents: row.vatCents,
    vatShares: parseVatShares(row.vatShares),
    // Le « Total HT » du bon, par la règle qui l'imprime (plan L6).
    pretaxCents: orderPretaxCents(row),
    totalCents: row.totalCents,
    currency: row.currency,
    customerLabel: customerLabelOf(row),
    companyId: row.companyId,
    fromSubscriptionId: row.fromSubscriptionId,
    origin: orderOriginOf(row),
    placedByStaffId: row.placedByStaffId,
    recurringDeltas: parseDeltas(row.recurringDeltas),
    placedAt: row.createdAt.toISOString(),
    ...linesAndGiftsOf(row),
    handoverToken: row.handoverToken,
    confirmedAt: row.confirmedAt === null ? null : row.confirmedAt.toISOString(),
    readyAt: row.readyAt === null ? null : row.readyAt.toISOString(),
    handedOverAt: row.handedOverAt === null ? null : row.handedOverAt.toISOString(),
    refunds: refunds.refunds,
    refundedCents: refunds.refundedCents,
  };
}

/**
 * Snapshot JSON → l'ajustement figé de la remise, ou `null`. Validé et non casté :
 * les commandes antérieures à la colonne n'en portent pas, et un JSON d'une autre
 * forme ne doit pas remonter en vue.
 */
/**
 * Le libellé figé de la promotion panier (L8b), ou rien : `NULL` sur toute
 * commande d'avant, et un JSON d'une autre forme ne remonte pas — le papier
 * retombe alors sur « Remise retrait <point> », ce qui reste vrai.
 */
function discountLabelFieldOf(value: Prisma.JsonValue | null): {
  readonly discountLabel?: DiscountLabelView;
} {
  const parsed = DISCOUNT_LABEL_SCHEMA.safeParse(value);
  return parsed.success ? { discountLabel: parsed.data } : {};
}

const DISCOUNT_LABEL_SCHEMA = z.object({ fr: z.string(), en: z.string(), it: z.string() });

function parseAdjustment(value: Prisma.JsonValue | null): CartAdjustment | null {
  return value === null ? null : cartAdjustmentSchema.parse(value);
}

/**
 * Snapshot JSON → l'ajustement ET le taux figés de la surtaxe, ou `null`.
 *
 * Validé comme la remise, et pour la même raison : toute commande antérieure à
 * la colonne porte `null`, et un JSON d'une autre forme n'a pas à remonter en
 * vue. Le taux en fait partie — il ne se recalcule pas depuis le montant.
 */
function parseLateFee(value: Prisma.JsonValue | null): LateFeeAdjustment | null {
  return value === null ? null : lateFeeAdjustmentSchema.parse(value);
}

/**
 * Colonne → le mode de TVA du port figé, ou `null` (commande d'avant le
 * réglage). Validé et non casté : le CHECK tient les valeurs en base, et le
 * schéma refuse ce qu'il ne connaît pas plutôt que de l'afficher.
 */
function parseDeliveryVatMode(value: string | null): DeliveryVatMode | null {
  return value === null ? null : deliveryVatModeSchema.parse(value);
}

/** Snapshot JSON → écarts vs gabarit récurrent, ou `null`. */
function parseDeltas(value: Prisma.JsonValue | null): RecurringDeltas | null {
  return value === null ? null : recurringDeltasSchema.parse(value);
}

/**
 * Les lignes et le cadeau. Rangé à part ou parmi les lignes, le cadeau se sert pareil :
 * une ligne marquée dans `lines`, et `gifts`.
 */
function linesAndGiftsOf(row: OrderRow): Pick<OrderView, "lines" | "gifts"> {
  const lines = row.lines.map(toLineView);
  const apart = giftOfRow(row.gift ?? null);
  if (apart !== null) {
    return {
      lines: [...lines, giftLineViewOf(apart, clienteleOf(row.companyId))],
      ...orderGiftsOf(apart),
    };
  }
  // Parmi les lignes, la valeur n'a jamais été enregistrée : `gifts` la dit `null`.
  return { lines, ...orderGiftsOf(lines.find((line) => line.gift === true) ?? null) };
}

/** La ligne marquée d'un cadeau rangé à part : à 0 €, taxe comprise aussi pour un particulier. */
function giftLineViewOf(gift: OrderGiftLine, clientele: OrderClientele): OrderLineView {
  const sealed = clientele === "public" ? 0 : null;
  return {
    sku: gift.sku,
    productName: gift.productName,
    unitPriceMillicents: 0,
    vatRate: gift.vatRate,
    quantity: gift.quantity,
    saleUnit: "piece",
    lineTotalCents: 0,
    unitPriceTtcCents: sealed,
    lineTotalTtcCents: sealed,
    pricing: null,
    allergens: gift.allergens,
    gift: true,
  };
}

function toLineView(line: ViewedLineRow): OrderLineView {
  return {
    sku: line.sku,
    productName: line.productNameSnapshot,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate.toNumber(),
    quantity: line.quantity,
    saleUnit: orderLineSaleUnitOf(line.sku, line.saleUnit),
    lineTotalCents: line.lineTotalCents,
    unitPriceTtcCents: line.unitPriceTtcCents,
    lineTotalTtcCents: line.lineTotalTtcCents,
    pricing: parseTrace(line),
    allergens: parseAllergens(line.allergens),
    ...(line.pickupDiscountEligible ? {} : { pickupDiscountEligible: false as const }),
    ...(line.giftOfferId === null ? {} : { gift: true as const }),
    // Absentes sans option : la vue d'une commande sans option ne change pas.
    ...(line.options.length === 0
      ? {}
      : {
          optionChoices: line.options.map((option) => ({
            group: option.groupId,
            groupName: option.groupName,
            choice: option.choiceKey,
            choiceLabel: option.choiceLabel,
            quantity: option.quantity,
          })),
        }),
  };
}

/**
 * « Remise retrait sur X € éligibles », lue sur les lignes **figées** — le
 * drapeau posé à la passation, jamais la règle du jour (lot C). Absente sans
 * remise ou sans ligne exclue.
 */
function pickupDiscountBaseFieldOf(row: OrderRow): Pick<OrderView, "pickupDiscountBase"> {
  const base = pickupDiscountBaseOf(
    row.discountCents > 0,
    row.lines.map((line) => ({
      sku: line.sku,
      lineTotalCents: line.lineTotalCents,
      lineTotalTtcCents: line.lineTotalTtcCents,
      eligible: line.pickupDiscountEligible,
    })),
  );
  return base === null ? {} : { pickupDiscountBase: base };
}

/** Le motif relu, étalé : absent pour une commande payée (`exactOptionalPropertyTypes`). */
function offerOfRow(row: {
  readonly id: string;
  readonly offerNature: string | null;
  readonly offerNote: string | null;
  readonly offerNotifiesCustomer: boolean | null;
}): { readonly offer?: OrderOfferReason } {
  const reason = offerReasonOfRow(row.id, row);
  return reason === undefined ? {} : { offer: reason };
}
