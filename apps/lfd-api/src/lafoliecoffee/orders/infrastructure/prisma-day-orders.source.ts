import {
  billingAddressPayloadSchema,
  type BillingAddressPayload,
  type PaymentStatus,
} from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { AddressKind, type Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type {
  OrderSheetDetails,
  ServiceDay,
  SheetCrate,
} from "../../../production/channels/commerce/index.js";
import {
  OrderCarrierFactsReader,
  type OrderCarrierFacts,
} from "../domain/ports/order-carrier-facts.reader.js";
import { DayOrdersSource, type SourcedDayOrder } from "../domain/ports/day-orders.source.js";
import { contactOf, pickupLabelOf } from "./atelier-sheet-parts.js";
import { offerMarkOf, settlementRegimeOf } from "../domain/services/settlement-regime.js";
import type { IntendedSettlement } from "../domain/value-objects/intended-settlement.js";
import {
  OUTSIDE_SETTLEMENT_SELECT,
  outsideSettlementOf,
  type OutsideSettlementColumns,
} from "./outside-settlement.view.js";
import { sheetCustomerPhoneOf } from "./sheet-customer-phone.js";
import { sheetSettlementOf } from "./sheet-settlement.js";
import { CarnetCrates, NO_CARNET_CRATES, sheetCrateOf } from "./carnet-crates.js";
import { fulfillmentOf } from "./order-fulfillment.parse.js";
import { subAccountNameOf } from "../domain/services/sub-account-name.js";
import { productionOptionsOf } from "../domain/services/production-line-options.js";
import {
  ORDER_LINE_OPTIONS_SELECT,
  optionChoicesOf,
  orderLineSaleUnitOf,
} from "./order-line-row.js";
import { preparedLinesOf } from "../domain/services/prepared-lines.js";
import { PREPARED_GIFT_SELECT, preparedGiftOf } from "./order-gift.columns.js";
import { siteIdOf } from "./pickup-site.parse.js";
import { planWhere } from "./plan-filter.js";

/**
 * **Ce que le commerce rend à la production**, et rien de plus — moins
 * l'échéance, que `SitedDayOrders` pose depuis les réglages du site (lot T0,
 * 2026-10-13) : cet adaptateur rend la fenêtre convenue à côté.
 *
 * ## Pourquoi cet adaptateur vit ici, et pas chez la production
 *
 * Le port est **déclaré** par la production — c'est elle qui dit ce dont elle a
 * besoin — et **implémenté** par le commerce, qui seul sait ce que ses statuts
 * veulent dire. `appBootstrap` relie les deux. C'est le DIP appliqué à une
 * frontière de contexte : le fournil dépend d'une abstraction qu'il possède, et
 * le commerce se plie à ce qu'on lui demande sans rien exposer d'autre.
 *
 * ⚠️ **La règle « producible » appartient au commerce.** Une commande annulée ou
 * en brouillon n'entre pas — mais c'est ici qu'on le décide, parce que la
 * production n'a pas à connaître l'énuméré des statuts d'une commande. Le jour
 * où un statut s'ajoute, un seul fichier bouge.
 *
 * ## Ce qui ne franchit PAS ce port
 *
 * Aucun montant, aucun statut, aucun jeton, aucune `OrderView`. Le fournil
 * reçoit ce qu'il fabrique et où ça va. Lui donner la vue du commerce aurait
 * remplacé une jointure SQL par une jointure de types — le même couplage, écrit
 * autrement.
 */
@Injectable()
export class PrismaDayOrdersSource extends DayOrdersSource {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async producibleFor(day: ServiceDay): Promise<readonly SourcedDayOrder[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        // La colonne est un `date` Postgres, lu par Prisma à minuit UTC : on
        // compose la borne de la même façon, comme `listForProduction` le fait
        // déjà. C'est exactement la conversion que le schéma `production` a
        // supprimée de son côté en gardant le jour en texte.
        requestedDeliveryDate: new Date(`${day.value}T00:00:00.000Z`),
        // 🔴 **Le fragment PARTAGÉ** (2026-09-17, « rassemble les règles »). Ce
        // filtre posait ses valeurs à la main, comme les trois autres surfaces
        // de production — et c'est précisément ce qui les avait laissées
        // diverger. `planWhere` porte la règle et sa raison ; la seule chose qui
        // reste propre à ce lecteur est la journée.
        ...planWhere(),
      },
      orderBy: { orderNumber: "asc" },
      select: DAY_ORDER_SELECT,
    });

    const carnet = await carnetCratesFor(this.prisma, rows);
    return rows.map((row) => sourcedDayOrderOf(row, carnet));
  }
}

/**
 * Ce que le livreur doit savoir, lu et résolu comme sur la fiche de commande
 * (`sheetDetailsOf`) : le bon de livraison ne peut pas dire autre chose.
 */
@Injectable()
export class PrismaOrderCarrierFactsReader extends OrderCarrierFactsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofOrders(orderIds: readonly string[]): Promise<ReadonlyMap<string, OrderCarrierFacts>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: DAY_ORDER_SELECT,
    });
    const carnet = await carnetCratesFor(this.prisma, rows);
    return new Map(
      rows.map((row) => {
        const { contact, crate } = sheetDetailsOf(row, carnet);
        return [row.id, { contact, crate }];
      }),
    );
  }
}

/**
 * Les adresses à contenant des sociétés dont une livraison n'est rattachée à
 * aucune adresse du carnet — une seule requête par arrêt, et aucune quand
 * toutes le sont.
 */
async function carnetCratesFor(
  prisma: PrismaService,
  rows: readonly DayOrderRow[],
): Promise<CarnetCrates> {
  const companyIds = [
    ...new Set(
      rows
        .filter((row) => row.fulfillmentMethod === "delivery" && row.deliveryAddress === null)
        .map((row) => row.companyId)
        .filter((id): id is string => id !== null),
    ),
  ];
  if (companyIds.length === 0) {
    return NO_CARNET_CRATES;
  }
  const addresses = await prisma.address.findMany({
    where: {
      companyId: { in: companyIds },
      kind: AddressKind.delivery,
      archivedAt: null,
      cratePickupTime: { not: null },
    },
    select: {
      companyId: true,
      ligne1: true,
      codePostal: true,
      ville: true,
      cratePickupMode: true,
      cratePickupTime: true,
      cratePickupEnd: true,
      cratePickupDay: true,
    },
  });
  return new CarnetCrates(addresses);
}

/** Ce que l'adaptateur lit d'une commande du jour. */
export const DAY_ORDER_SELECT = {
  id: true,
  // La société : la clé du carnet, quand la livraison n'est rattachée à aucune adresse.
  companyId: true,
  orderNumber: true,
  fulfillmentMethod: true,
  fulfillment: true,
  pickupAddress: true,
  deliveryAddressSnapshot: true,
  note: true,
  externalOrderNumber: true,
  // La récupération de contenant, lue sur l'adresse livrée et figée au bon.
  deliveryAddress: {
    select: {
      cratePickupMode: true,
      cratePickupTime: true,
      cratePickupEnd: true,
      cratePickupDay: true,
    },
  },
  fromSubscriptionId: true,
  placedByStaffId: true,
  clientele: true,
  placedOffPlan: true,
  // Le règlement que le tableau des retraits imprime (`sheetSettlementOf`).
  ...OUTSIDE_SETTLEMENT_SELECT,
  paymentStatus: true,
  totalCents: true,
  offerNature: true,
  intendedSettlement: true,
  company: {
    select: {
      enseigne: true,
      raisonSociale: true,
      parentCompany: { select: { enseigne: true, raisonSociale: true } },
      // Le détenteur : le repli du contact, comme sur la fiche de l'écran.
      memberships: {
        where: { role: "owner" },
        take: 1,
        select: { user: { select: { firstName: true, lastName: true, phone: true } } },
      },
    },
  },
  placedBy: { select: { firstName: true, lastName: true, email: true, phone: true } },
  lines: {
    select: {
      sku: true,
      productNameSnapshot: true,
      quantity: true,
      saleUnit: true,
      madeToOrder: true,
      options: ORDER_LINE_OPTIONS_SELECT,
    },
  },
  gift: PREPARED_GIFT_SELECT,
} satisfies Prisma.OrderSelect;

/** Une commande du jour telle que la requête la rend. */
export type DayOrderRow = Prisma.OrderGetPayload<{ select: typeof DAY_ORDER_SELECT }>;

/**
 * La ligne de commande, traduite pour le fournil : ce qu'il fabrique, où ça
 * va, et ce que le bon imprime — rien d'autre.
 */
export function sourcedDayOrderOf(
  row: DayOrderRow,
  carnet: CarnetCrates = NO_CARNET_CRATES,
): SourcedDayOrder {
  return {
    order: {
      orderId: row.id,
      reference: row.orderNumber,
      customerLabel: labelOf(row.company, row.placedBy),
      fulfillmentMethod: row.fulfillmentMethod === "delivery" ? "delivery" : "pickup",
      destination: destinationOf(
        row.fulfillmentMethod,
        row.pickupAddress,
        row.deliveryAddressSnapshot,
      ),
      // La colonne figée par l'agrégat, telle quelle : un `NULL` d'avant la
      // distinction reste inconnu, il n'est pas redéduit de `company_id`.
      clientele: row.clientele,
      // Le site figé à la passation (S2) ; `null` en livraison ou avant le lot.
      siteId: row.fulfillmentMethod === "delivery" ? null : siteIdOf(row.pickupAddress),
      // Posé par `Order.receiveOffPlan`, définitif : le commerce le sait
      // toujours, la colonne n'est jamais nulle.
      offPlan: row.placedOffPlan,
      lines: preparedLinesOf(row.lines, preparedGiftOf(row.gift)).map((line) => ({
        sku: line.sku,
        productName: line.productNameSnapshot,
        quantity: line.quantity,
        saleUnit: orderLineSaleUnitOf(line.sku, line.saleUnit),
        // Scellé à la passation (`le-sur-mesure.md`, M2), servi
        // tel quel : le fournil ne relit jamais le catalogue.
        madeToOrder: line.madeToOrder,
        // Les options figées (`plan-options-de-commande.md`, § 3.4) : le
        // fournil les recopie et les affiche, le compte n'en dépend pas.
        options: productionOptionsOf(optionChoicesOf(line.options)),
      })),
      sheetDetails: sheetDetailsOf(row, carnet),
    },
    window: fulfillmentOf(row.fulfillment).window.value,
  };
}

/**
 * De quoi poser la feuille sur la bonne pile.
 *
 * L'ENSEIGNE d'abord : c'est le nom qu'on crie au fournil. La raison sociale
 * ensuite, puis la personne — une commande zéro friction n'a pas de société, et
 * une feuille anonyme est une feuille qu'on ne peut pas classer.
 */
function labelOf(
  company: { readonly enseigne: string | null; readonly raisonSociale: string } | null,
  placedBy: { readonly firstName: string; readonly lastName: string; readonly email: string },
): string {
  if (company !== null) {
    const enseigne = company.enseigne ?? "";
    return enseigne === "" ? company.raisonSociale : enseigne;
  }
  const fullName = `${placedBy.firstName} ${placedBy.lastName}`.trim();
  return fullName === "" ? placedBy.email : fullName;
}

/**
 * Le lieu, **déjà résolu en une ligne**.
 *
 * La production reçoit un mot, pas une adresse structurée : elle n'a pas à
 * savoir qu'un retrait porte un point et une livraison un instantané postal.
 * Ce qui charge un véhicule, c'est « Le Labo » ou « 12 rue du Four, Tignes ».
 */
function destinationOf(method: string, pickup: unknown, delivery: unknown): string {
  const source = method === "delivery" ? delivery : pickup;
  if (typeof source !== "object" || source === null) {
    return "";
  }
  const read = (key: string): string => {
    const value = key in source ? (source as Record<string, unknown>)[key] : undefined;
    return typeof value === "string" ? value : "";
  };
  const label = read("label");
  const street = read("ligne1");
  const city = read("ville");
  const parts = method === "delivery" ? [street, city] : [label === "" ? street : label];
  return parts.filter((part) => part !== "").join(", ");
}

/** Ce que la requête rend d'une commande, réduit à ce que le bon lit. */
interface SheetSource extends OutsideSettlementColumns {
  readonly paymentStatus: PaymentStatus;
  readonly totalCents: number;
  readonly offerNature: string | null;
  readonly intendedSettlement: IntendedSettlement | null;
  readonly fulfillmentMethod: string;
  readonly fulfillment: Parameters<typeof fulfillmentOf>[0];
  readonly pickupAddress: unknown;
  readonly deliveryAddressSnapshot: unknown;
  readonly note: string;
  readonly externalOrderNumber: string | null;
  readonly companyId: string | null;
  readonly deliveryAddress: {
    readonly cratePickupMode: string | null;
    readonly cratePickupTime: string | null;
    readonly cratePickupEnd: string | null;
    readonly cratePickupDay: string | null;
  } | null;
  readonly fromSubscriptionId: string | null;
  readonly placedByStaffId: string | null;
  readonly company:
    | (Parameters<typeof contactOf>[1] & {
        readonly enseigne: string;
        readonly raisonSociale: string;
        readonly parentCompany: {
          readonly enseigne: string;
          readonly raisonSociale: string;
        } | null;
      })
    | null;
  readonly placedBy: {
    readonly firstName: string;
    readonly lastName: string;
    readonly email: string;
    readonly phone: string;
  };
}

/**
 * **Le reste du bon, résolu ici** (E1b, 2026-10-06) — les mêmes règles que la
 * fiche de l'écran (`listForProduction`), par les mêmes fonctions
 * (`atelier-sheet-parts.ts`) : le dossier envoyé à l'arrêt et l'impression de
 * l'écran sont le même papier.
 *
 * L'origine se réduit à « passée par un abonnement », la seule qui apprenne
 * quelque chose au fournil — la règle d'`orderOriginOf` : une commande saisie
 * par l'équipe n'est pas récurrente, même tirée d'un abonnement.
 */
function sheetDetailsOf(row: SheetSource, carnet: CarnetCrates): OrderSheetDetails {
  const agreed = fulfillmentOf(row.fulfillment);
  const pickup = addressOf(row.pickupAddress);
  const address =
    row.fulfillmentMethod === "delivery" ? addressOf(row.deliveryAddressSnapshot) : pickup;
  const window = agreed.window.value;
  const contact = contactOf(agreed, row.company);
  return {
    // Un sous-compte se nomme avec son principal : « principal - sous-compte ».
    tradeName: subAccountNameOf(row.company) ?? row.company?.enseigne ?? "",
    legalName: legalNameOf(row),
    pickupLabel: pickupLabelOf(pickup),
    address:
      address === null
        ? null
        : {
            line1: address.ligne1,
            line2: address.ligne2,
            postalCode: address.codePostal,
            city: address.ville,
          },
    window: window === null ? null : { start: window.start, end: window.end },
    contact,
    signatureRequired: agreed.signatureRequired.value,
    note: row.note,
    recurring: row.placedByStaffId === null && row.fromSubscriptionId !== null,
    externalOrderNumber: row.externalOrderNumber,
    crate: row.fulfillmentMethod === "delivery" ? crateOf(row, address, carnet) : null,
    // L'acheteur n'est le repli que sans société : un pro a son détenteur.
    customerPhone: sheetCustomerPhoneOf(contact, row.company === null ? row.placedBy : null),
    settlement: sheetSettlementOf(
      settlementRegimeOf(
        row.paymentStatus,
        row.totalCents,
        row.settlementVenue,
        offerMarkOf(row.offerNature),
        row.intendedSettlement,
      ),
      outsideSettlementOf(row),
    ),
    // Figées sur la commande à la passation : le fournil les recopie à l'arrêt.
    addressNote: agreed.addressNote ?? "",
    procedure: (agreed.procedure ?? []).map((step) => ({ title: step.title, body: step.body })),
  };
}

/**
 * La récupération de contenant d'une livraison : celle de l'adresse du carnet
 * à laquelle la commande est rattachée, sinon celle que le carnet de sa
 * société porte aux mêmes lignes postales (`CarnetCrates`).
 */
function crateOf(
  row: SheetSource,
  address: BillingAddressPayload | null,
  carnet: CarnetCrates,
): SheetCrate | null {
  if (row.deliveryAddress !== null) {
    return sheetCrateOf(row.deliveryAddress);
  }
  if (row.companyId === null || address === null) {
    return null;
  }
  return sheetCrateOf(carnet.of(row.companyId, address));
}

/** La raison sociale — ou la personne, sur une commande sans société (`customerLabelOf`). */
function legalNameOf(row: SheetSource): string {
  if (row.company !== null && row.company.raisonSociale !== "") {
    return row.company.raisonSociale;
  }
  const fullName = `${row.placedBy.firstName} ${row.placedBy.lastName}`.trim();
  return fullName === "" ? row.placedBy.email : fullName;
}

/**
 * Le snapshot postal, validé. Un JSON d'une autre forme rend `null` plutôt que
 * de faire échouer l'arrêt : une adresse illisible ne vaut pas une journée
 * qu'on ne peut pas arrêter, et le bon garde sa destination en une ligne.
 */
function addressOf(value: unknown): BillingAddressPayload | null {
  const parsed = billingAddressPayloadSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
