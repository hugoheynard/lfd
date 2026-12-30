import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { RecurringSkuUsage } from "../../../recurring/channels/commerce/index.js";
import { ShopCartSkuUsage } from "../../../shop-cart/channels/commerce/index.js";
import {
  SaleReferenceUsage,
  type SaleReferenceQuery,
  type SaleReferenceUse,
} from "../../../pim/channels/b2b-platform/sale-reference-usage/sale-reference-usage.js";
import { shopSkuOf } from "../domain/shop-sku.js";

/** Les portées tarifaires qui nomment une référence (`saleReferenceOf`, pricing). */
const REFERENCE_SCOPES = ["product", "variant"];

type Lookup = (skus: readonly string[]) => Promise<ReadonlySet<string>>;

/**
 * **Où une référence de vente a déjà servi, dans le commerce** — l'implémentation
 * du port que le référentiel déclare (`saisir-un-prix.md`, § 3).
 *
 * La référence se calcule par `shopSkuOf`, le seul point qui la décide — jamais
 * un SKU produit lu en direct. Les lectures ignorent le mur tenant, et c'est
 * le sujet : la question est « quelqu'un, n'importe où, l'a-t-il utilisée ? »,
 * posée par le référentiel pour figer une unité, pas par un client. Rien n'en
 * sort que des catégories : aucune société, aucun montant.
 *
 * Tout statut compte : une commande annulée ou un brouillon, une décision
 * close, un gabarit archivé ont été lus dans l'unité d'alors.
 */
@Injectable()
export class PrismaSaleReferenceUsage extends SaleReferenceUsage {
  constructor(
    private readonly prisma: PrismaService,
    private readonly carts: ShopCartSkuUsage,
    private readonly baskets: RecurringSkuUsage,
  ) {
    super();
  }

  async usesOf(
    references: readonly SaleReferenceQuery[],
  ): Promise<ReadonlyMap<string, readonly SaleReferenceUse[]>> {
    const shopSkus = [...new Set(references.map(shopSkuOf))];
    const found = await Promise.all(
      this.lookups().map(async ([use, lookup]) => [use, await lookup(shopSkus)] as const),
    );
    return new Map(
      references.map((reference) => {
        const shopSku = shopSkuOf(reference);
        return [reference.sku, found.filter(([, skus]) => skus.has(shopSku)).map(([use]) => use)];
      }),
    );
  }

  private lookups(): readonly (readonly [SaleReferenceUse, Lookup])[] {
    return [
      ["order", (skus) => this.ordered(skus)],
      ["order_draft", (skus) => this.drafted(skus)],
      ["shop_cart", (skus) => this.carts.skusInCarts(skus)],
      ["subscription", (skus) => this.baskets.skusInBaskets(skus)],
      ["resupply", (skus) => this.resupplies(skus)],
      ["bundle", (skus) => this.scalar(this.prisma.bundleChoice, skus)],
      ["price_template", (skus) => this.inLines(this.prisma.priceTemplate, skus)],
      ["price_rule", (skus) => this.scoped(this.prisma.priceRule, skus)],
      ["price_floor", (skus) => this.scoped(this.prisma.priceFloor, skus)],
      ["volume_ladder", (skus) => this.scoped(this.prisma.volumeLadder, skus)],
      ["mercuriale", (skus) => this.mercuriales(skus)],
      ["volume_commitment", (skus) => this.scoped(this.prisma.volumeCommitment, skus)],
    ];
  }

  /** Les brouillons de commande, ceux des sociétés et ceux des particuliers. */
  private async drafted(skus: readonly string[]): Promise<ReadonlySet<string>> {
    const [companies, particulars] = await Promise.all([
      this.inPayloads(this.prisma.orderDraft, skus),
      this.inPayloads(this.prisma.particularOrderDraft, skus),
    ]);
    return new Set([...companies, ...particulars]);
  }

  /** Une table qui porte la référence dans une colonne `sku`. */
  private async scalar(
    table: {
      findMany(args: {
        where: { sku: { in: string[] } };
        select: { sku: true };
        distinct: "sku"[];
      }): Promise<readonly { readonly sku: string }[]>;
    },
    skus: readonly string[],
  ): Promise<ReadonlySet<string>> {
    const rows = await table.findMany({
      where: { sku: { in: [...skus] } },
      select: { sku: true },
      distinct: ["sku"],
    });
    return new Set(rows.map((row) => row.sku));
  }

  /** Une décision dont la portée nomme une référence, ouverte, suspendue ou close. */
  private async scoped(
    table: {
      findMany(args: {
        where: { scopeType: { in: string[] }; scopeId: { in: string[] } };
        select: { scopeId: true };
        distinct: "scopeId"[];
      }): Promise<readonly { readonly scopeId: string | null }[]>;
    },
    skus: readonly string[],
  ): Promise<ReadonlySet<string>> {
    const rows = await table.findMany({
      where: { scopeType: { in: REFERENCE_SCOPES }, scopeId: { in: [...skus] } },
      select: { scopeId: true },
      distinct: ["scopeId"],
    });
    return new Set(rows.flatMap((row) => (row.scopeId === null ? [] : [row.scopeId])));
  }

  /**
   * Une mercuriale : sa grille, l'un de ses avenants datés — un article
   * ajouté par avenant a été négocié dans l'unité d'alors, comme la grille —,
   * ou une ligne `variant` de sa remise générale, taux ou exclusion
   * (`la-remise-generale.md`, § 4).
   */
  private async mercuriales(skus: readonly string[]): Promise<ReadonlySet<string>> {
    const [grids, amendments, discounts, amendedDiscounts] = await Promise.all([
      this.inLines(this.prisma.companyMercuriale, skus),
      this.inLines(this.prisma.companyMercurialeAmendment, skus),
      this.inDiscounts(this.prisma.companyMercuriale, skus),
      this.inDiscounts(this.prisma.companyMercurialeAmendment, skus),
    ]);
    return new Set([...grids, ...amendments, ...discounts, ...amendedDiscounts]);
  }

  /** Une remise générale `{ rules: [{ target: "variant", targetId }] }` en JSON. */
  private async inDiscounts(
    table: {
      findFirst(args: {
        where: {
          generalDiscount: {
            path: string[];
            array_contains: { target: string; targetId: string }[];
          };
        };
        select: { id: true };
      }): Promise<unknown>;
    },
    skus: readonly string[],
  ): Promise<ReadonlySet<string>> {
    const hits = await Promise.all(
      skus.map(async (sku) => {
        const row = await table.findFirst({
          where: {
            generalDiscount: {
              path: ["rules"],
              array_contains: [{ target: "variant", targetId: sku }],
            },
          },
          select: { id: true },
        });
        return row === null ? null : sku;
      }),
    );
    return new Set(hits.filter((sku): sku is string => sku !== null));
  }

  /** Commandée, payée ou offerte : un article seulement donné a déjà une unité figée. */
  private async ordered(skus: readonly string[]): Promise<ReadonlySet<string>> {
    const [paid, offered] = await Promise.all([
      this.scalar(this.prisma.orderLine, skus),
      this.scalar(this.prisma.orderGift, skus),
    ]);
    return new Set([...paid, ...offered]);
  }

  /** Les réassorts : demandés, reçus, ou en brouillon au fournil. */
  private async resupplies(skus: readonly string[]): Promise<ReadonlySet<string>> {
    const [asked, received, drafted] = await Promise.all([
      this.scalar(this.prisma.siteResupplyLine, skus),
      this.scalar(this.prisma.resupplyReceiptLine, skus),
      this.inLines(this.prisma.bakehouseResupplyDraft, skus),
    ]);
    return new Set([...asked, ...received, ...drafted]);
  }

  /** Une grille `lines: [{ sku, … }]` en JSON — une requête par référence. */
  private async inLines(
    table: {
      findFirst(args: {
        where: { lines: { array_contains: { sku: string }[] } };
        select: { id: true };
      }): Promise<unknown>;
    },
    skus: readonly string[],
  ): Promise<ReadonlySet<string>> {
    const hits = await Promise.all(
      skus.map(async (sku) => {
        const row = await table.findFirst({
          where: { lines: { array_contains: [{ sku }] } },
          select: { id: true },
        });
        return row === null ? null : sku;
      }),
    );
    return new Set(hits.filter((sku): sku is string => sku !== null));
  }

  /** Un brouillon ou un panier : `payload.lines: [{ sku, … }]` en JSON. */
  private async inPayloads(
    table: {
      findFirst(args: {
        where: { payload: { path: string[]; array_contains: { sku: string }[] } };
        select: { id: true };
      }): Promise<unknown>;
    },
    skus: readonly string[],
  ): Promise<ReadonlySet<string>> {
    const hits = await Promise.all(
      skus.map(async (sku) => {
        const row = await table.findFirst({
          where: { payload: { path: ["lines"], array_contains: [{ sku }] } },
          select: { id: true },
        });
        return row === null ? null : sku;
      }),
    );
    return new Set(hits.filter((sku): sku is string => sku !== null));
  }
}
