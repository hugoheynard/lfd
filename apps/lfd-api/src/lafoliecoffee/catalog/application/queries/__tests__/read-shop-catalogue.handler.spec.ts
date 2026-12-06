import { ShopCatalogueOffers } from "../../shop-catalogue-offers.js";
import type { ShelfPromotionOffers } from "../../../../promotions/application/shelf-promotion-offers.js";
import { livePromotion } from "../../../../promotions/domain/__tests__/live-promotion.fixture.js";
import { shelfPromotionOffers } from "../../../../promotions/application/__tests__/promotion-supply.doubles.js";
import { FixedLineClassifications } from "../../../../orders/domain/ports/__tests__/line-classification-doubles.js";
import { pickupsOpenToAll } from "../../../../pickup-addresses/application/__tests__/pickup-address-doubles.js";
import { GivenDeliveryAvailability } from "../../../../delivery-availability/domain/ports/__tests__/delivery-availability-doubles.js";
import type { OrderCutoffView } from "@lfd/contracts";

import {
  FixedStopwatch,
  RecordingTimings,
} from "../../../../../platform/metrics/__tests__/metrics-doubles.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { ownPricingParties } from "../../../../pricing/application/__tests__/pricing-parties.doubles.js";
import { Pricer } from "../../../../pricing/application/pricer.js";
import { PricingMaterialsLoader } from "../../../../pricing/application/pricing-materials.loader.js";
import type { CompanyMercuriale } from "../../../../pricing/domain/entities/company-mercuriale.js";
import { CompanyMercurialeReader } from "../../../../pricing/domain/ports/company-mercuriale.reader.js";
import type { CustomerVolumeReader } from "../../../../pricing/domain/ports/customer-volume.reader.js";
import type { PriceFloorReader } from "../../../../pricing/domain/ports/price-floor.reader.js";
import type { PriceRuleReader } from "../../../../pricing/domain/ports/price-rule.reader.js";
import type { SkuVolumeReader } from "../../../../pricing/domain/ports/sku-volume.reader.js";
import { VolumeCommitmentReader } from "../../../../pricing/domain/ports/volume-commitment.reader.js";
import type { VolumeLadderReader } from "../../../../pricing/domain/ports/volume-ladder.reader.js";
import type { VolumeCommitment } from "../../../../pricing/domain/volume-commitment.js";
import { ShopOrderCutoffsReader } from "../../../domain/ports/shop-order-cutoffs.reader.js";
import { CanonicalPriceHistoryReader } from "../../../domain/ports/canonical-price-history.reader.js";
import {
  CatalogReader,
  type ResolvedCatalogItem,
  type ShopAudience,
} from "../../../domain/ports/catalog.reader.js";
import { catalogItem, InMemoryCatalogOperations } from "../../__tests__/sale-operations-doubles.js";
import { GivenPricesPerKg } from "../../__tests__/price-per-kg-doubles.js";
import { ShopCataloguePricing } from "../../shop-catalogue-pricing.service.js";
import { ReadShopCatalogueHandler, ReadShopCatalogueQuery } from "../read-shop-catalogue.js";
import { CatalogViewers } from "../../catalog-viewers.service.js";
import { InMemoryServedCompanies } from "../../../infrastructure/in-memory-served-companies.js";
import { viewerAudience, type CatalogViewer } from "../../../domain/catalog-viewer.js";
import { noLinePromotionSupply } from "../../../../promotions/application/__tests__/promotion-supply.doubles.js";
import type { CatalogPricing } from "../../../domain/catalog-pricing.js";

/**
 * La vitrine sans jeton, publique ou pro (2026-10-19) — montée sur la VRAIE
 * porte de prix, doublée à ses ports : c'est elle qui dit ce qu'un visiteur
 * paie, et la doubler ferait éprouver le handler contre une fiction. Aucune
 * date n'est comparée au mur : l'horloge est figée et rien ne porte de fenêtre.
 */

const NOW = new Date(0);
const PRO_MILLICENTS = 200_000;
const PUBLIC_MILLICENTS = 250_237;

/** Le lecteur : rend la vitrine de l'audience demandée, et note laquelle. */
class SellableCatalog extends CatalogReader {
  readonly audiences: ShopAudience[] = [];

  constructor(
    private readonly byAudience: Readonly<Record<ShopAudience, readonly ResolvedCatalogItem[]>>,
  ) {
    super();
  }

  listSellable(viewer: CatalogViewer): Promise<ResolvedCatalogItem[]> {
    const audience = viewerAudience(viewer);
    this.audiences.push(audience);
    return Promise.resolve([...this.byAudience[audience]]);
  }

  findByShopSku(): Promise<ResolvedCatalogItem | null> {
    return Promise.reject(new Error("lecture inattendue"));
  }

  listByShopSkus(): Promise<ReadonlyMap<string, ResolvedCatalogItem>> {
    return Promise.reject(new Error("lecture inattendue"));
  }
}

/** Les mercuriales : note pour QUI on les demande. Aucune n'est posée. */
class AskedMercuriales extends CompanyMercurialeReader {
  readonly askedFor: (string | null)[] = [];

  liveFor(companyId: string | null): Promise<CompanyMercuriale | null> {
    this.askedFor.push(companyId);
    return Promise.resolve(null);
  }
  liveAsOf(companyId: string | null): Promise<CompanyMercuriale | null> {
    this.askedFor.push(companyId);
    return Promise.resolve(null);
  }
  listFor(): Promise<readonly CompanyMercuriale[]> {
    return Promise.reject(new Error("lecture inattendue"));
  }
  liveEverywhere(): Promise<readonly CompanyMercuriale[]> {
    return Promise.reject(new Error("lecture inattendue"));
  }
}

/** Les engagements : note pour QUI on les demande. */
class AskedCommitments extends VolumeCommitmentReader {
  readonly askedFor: (string | null)[] = [];

  liveFor(companyId: string | null): Promise<readonly VolumeCommitment[]> {
    this.askedFor.push(companyId);
    return Promise.resolve([]);
  }
  liveAsOf(companyId: string | null): Promise<readonly VolumeCommitment[]> {
    this.askedFor.push(companyId);
    return Promise.resolve([]);
  }
}

const noPriceHistory = new (class extends CanonicalPriceHistoryReader {
  pricingAt(): Promise<ReadonlyMap<string, CatalogPricing>> {
    return Promise.resolve(new Map());
  }
  startsAt(): Promise<Date | null> {
    return Promise.resolve(null);
  }
})();

const noPriceRules: PriceRuleReader = {
  listArchived: () => Promise.resolve([]),
  inScopes: () => Promise.resolve([]),
  inScopesAt: () => Promise.resolve([]),
  candidatesFor: () => Promise.resolve([]),
  listAll: () => Promise.resolve([]),
};

const noPriceFloors: PriceFloorReader = {
  inScopes: () => Promise.resolve([]),
  inScopesAt: () => Promise.resolve([]),
  candidatesFor: () => Promise.resolve([]),
  listAll: () => Promise.resolve([]),
};

const noSkuVolumes: SkuVolumeReader = { volumesFor: () => Promise.resolve(new Map()) };

const noVolumeLadders: VolumeLadderReader = {
  inScopes: () => Promise.resolve([]),
  inScopesAt: () => Promise.resolve([]),
  candidatesFor: () => Promise.resolve([]),
  listAll: () => Promise.resolve([]),
};

const noCustomerVolumes: CustomerVolumeReader = {
  volumesFor: () => Promise.resolve(new Map<string, number>()),
  committedVolumesFor: () => Promise.resolve(new Map<string, number>()),
};

/** Les heures limites en vigueur : celles qu'on lui donne. */
class GivenCutoffs extends ShopOrderCutoffsReader {
  constructor(private readonly rules: readonly OrderCutoffView[]) {
    super();
  }

  list(): Promise<readonly OrderCutoffView[]> {
    return Promise.resolve(this.rules);
  }
}

/** La règle générale de la boutique en production : la veille à 23 h. */
const GENERAL_EVE_23: OrderCutoffView = {
  id: "general",
  pickupAddressId: null,
  pickupLabel: null,
  weekday: null,
  daysBefore: 1,
  time: "23:00",
  graceMinutes: 30,
};

const BAGUETTE = "PAI-001";
const RESERVED = "PRO-001";

/**
 * La référence sous laquelle la vitrine sert la fiche : celle de sa
 * déclinaison par défaut depuis la bascule (`plan-defaut-sous-sa-reference.md`,
 * L3) — la référence produit jusque-là.
 */
function sold(productSku: string): string {
  return catalogItem(productSku).sku;
}

function fixture(
  publicItems: readonly ResolvedCatalogItem[] = [
    catalogItem(BAGUETTE, { unitPriceMillicents: PUBLIC_MILLICENTS }),
  ],
  cutoffs: readonly OrderCutoffView[] = [GENERAL_EVE_23],
  offers: ShelfPromotionOffers = shelfPromotionOffers(),
) {
  const catalog = new SellableCatalog({
    pro: [
      catalogItem(BAGUETTE, { unitPriceMillicents: PRO_MILLICENTS, isFeatured: true }),
      catalogItem(RESERVED, { audience: "pro" }),
    ],
    public: publicItems,
  });
  const mercuriales = new AskedMercuriales();
  const commitments = new AskedCommitments();
  const pricer = new Pricer(
    new PricingMaterialsLoader(
      noPriceRules,
      mercuriales,
      noPriceFloors,
      noSkuVolumes,
      noVolumeLadders,
      commitments,
      noCustomerVolumes,
      noLinePromotionSupply(),
    ),
    new FixedClock(NOW),
    noPriceHistory,
    ownPricingParties(),
    new RecordingTimings(),
    new FixedStopwatch(),
  );
  const pricing = new ShopCataloguePricing(
    catalog,
    pricer,
    new InMemoryCatalogOperations(),
    new FixedClock(NOW),
    new GivenCutoffs(cutoffs),
    new GivenPricesPerKg(),
    new CatalogViewers(new InMemoryServedCompanies()),
    new ShopCatalogueOffers(
      offers,
      new FixedLineClassifications(),
      new GivenDeliveryAvailability(),
      pickupsOpenToAll("pickup_1"),
    ),
  );
  return { handler: new ReadShopCatalogueHandler(pricing), catalog, mercuriales, commitments };
}

describe("ReadShopCatalogueHandler", () => {
  it("sans audience : la vitrine PUBLIQUE, à l'étiquette publique", async () => {
    const { handler, catalog } = fixture();

    const view = await handler.execute(new ReadShopCatalogueQuery("fr"));

    expect(catalog.audiences).toEqual(["public"]);
    expect(view.items.map((item) => [item.sku, item.unitPriceMillicents])).toEqual([
      [sold(BAGUETTE), PUBLIC_MILLICENTS],
    ]);
  });

  it("audience pro : le rayon des pros au tarif pro de BASE, hors taxe", async () => {
    const { handler, catalog } = fixture();

    const view = await handler.execute(new ReadShopCatalogueQuery("fr", "pro"));

    expect(catalog.audiences).toEqual(["pro"]);
    expect(view.items.map((item) => item.sku)).toEqual([sold(BAGUETTE), sold(RESERVED)]);
    expect(view.items[0]).toMatchObject({
      unitPriceMillicents: PRO_MILLICENTS,
      isFeatured: true,
    });
    // Le TTC suit le HT servi : même dérivation que la vue d'un pro reconnu.
    expect(view.items[0]?.unitPriceTtcCents).toBe(211);
  });

  it("🔴 audience pro : la porte ne reçoit AUCUNE société — aucune mercuriale, aucun engagement lisible", async () => {
    const { handler, mercuriales, commitments } = fixture();

    await handler.execute(new ReadShopCatalogueQuery("fr", "pro"));

    expect(mercuriales.askedFor.every((companyId) => companyId === null)).toBe(true);
    expect(commitments.askedFor.every((companyId) => companyId === null)).toBe(true);
  });

  describe("la limite propre d'un article (§9 de l'heure limite, 2026-10-21)", () => {
    const BUCHE = "BUC-001";
    const EVE_18 = "TAR-001";
    const SAME_DAY = "PAI-002";
    const items = [
      catalogItem(BUCHE, {
        orderTimeLimit: { daysBefore: 2, time: "12:00", graceMinutes: 15, staffMayExceed: false },
      }),
      catalogItem(EVE_18, {
        orderTimeLimit: { daysBefore: 1, time: "18:00", graceMinutes: 0, staffMayExceed: false },
      }),
      catalogItem(SAME_DAY, {
        orderTimeLimit: { daysBefore: 0, time: "09:00", graceMinutes: 0, staffMayExceed: false },
      }),
      catalogItem(BAGUETTE),
    ];
    const limitsOf = (view: Awaited<ReturnType<ReadShopCatalogueHandler["execute"]>>) =>
      view.items.map((item) => [item.sku, item.orderTimeLimit ?? null]);

    it("ne sert que les limites PLUS STRICTES que la générale, sans la grâce", async () => {
      const { handler } = fixture(items);

      const view = await handler.execute(new ReadShopCatalogueQuery("fr"));

      expect(limitsOf(view)).toEqual([
        [sold(BUCHE), { daysBefore: 2, time: "12:00" }],
        [sold(EVE_18), { daysBefore: 1, time: "18:00" }],
        [sold(SAME_DAY), null],
        [sold(BAGUETTE), null],
      ]);
    });

    it("🔴 la clé est ABSENTE du fil pour un article qui suit la règle générale", async () => {
      const { handler } = fixture(items);

      const view = await handler.execute(new ReadShopCatalogueQuery("fr"));

      expect(Object.keys(view.items[3] ?? {})).not.toContain("orderTimeLimit");
    });

    it("heure limite générale désactivée (aucune règle) : toute limite d'article se montre", async () => {
      const { handler } = fixture(items, []);

      const view = await handler.execute(new ReadShopCatalogueQuery("fr"));

      expect(limitsOf(view)[2]).toEqual([sold(SAME_DAY), { daysBefore: 0, time: "09:00" }]);
    });

    it("une règle d'un seul jour n'est pas la règle générale", async () => {
      const { handler } = fixture(items, [{ ...GENERAL_EVE_23, weekday: "sun", daysBefore: 3 }]);

      const view = await handler.execute(new ReadShopCatalogueQuery("fr"));

      expect(limitsOf(view)[3]).toEqual([sold(BAGUETTE), null]);
      expect(limitsOf(view)[1]).toEqual([sold(EVE_18), { daysBefore: 1, time: "18:00" }]);
    });
  });

  // Lot L10 : au rayon, une promotion conditionnée par l'acheminement se
  // MENTIONNE, et ne baisse pas le prix — l'acheminement y est inconnu.
  describe("la mention des promotions d'acheminement (L10)", () => {
    const EN_RETRAIT = livePromotion({
      id: "retrait",
      fulfillment: { kind: "basket", pickup: { points: ["pickup_1"] }, delivery: "none" },
      validFrom: new Date(0),
    });

    it("mentionne la promotion sur la vignette, au prix inchangé", async () => {
      const offers = shelfPromotionOffers([EN_RETRAIT], NOW);
      const { handler } = fixture(undefined, undefined, offers);

      const view = await handler.execute(new ReadShopCatalogueQuery("fr"));

      expect(view.items[0]).toMatchObject({
        unitPriceMillicents: PUBLIC_MILLICENTS,
        fulfillmentOffers: [{ effect: { kind: "percent", basisPoints: 2_000 } }],
      });
      // La mention ne cite plus l'acheminement (`plan-texte-de-la-vignette.md`).
      expect(view.items[0]?.fulfillmentOffers?.[0]).toEqual({
        effect: { kind: "percent", basisPoints: 2_000 },
      });
      expect(view.items[0]).not.toHaveProperty("catalogPriceMillicents");
    });

    it("sert le texte réglé dans la langue demandée", async () => {
      const worded = {
        ...EN_RETRAIT,
        tileText: { fr: "−20 % au retrait", en: "−20% at pickup", it: null },
      };
      const { handler } = fixture(undefined, undefined, shelfPromotionOffers([worded], NOW));

      const view = await handler.execute(new ReadShopCatalogueQuery("en"));

      expect(view.items[0]?.fulfillmentOffers?.[0]?.text).toBe("−20% at pickup");
    });

    // L12 : « ne mentionne rien sous l'ancien chemin » est retiré avec lui ;
    // sans promotion, la clé reste absente du fil.
    it("ne mentionne rien sans promotion, et la clé reste absente du fil", async () => {
      const { handler } = fixture(undefined, undefined, shelfPromotionOffers([], NOW));

      const view = await handler.execute(new ReadShopCatalogueQuery("fr"));

      expect(view.items[0]).not.toHaveProperty("fulfillmentOffers");
    });

    it("l'aperçu pro déclaré ne mentionne qu'une promotion « tout le monde »", async () => {
      const pros = { ...EN_RETRAIT, id: "pros", audiences: [{ kind: "pros" as const }] };
      const offers = shelfPromotionOffers([pros], NOW);
      const { handler } = fixture(undefined, undefined, offers);

      const view = await handler.execute(new ReadShopCatalogueQuery("fr", "pro"));

      expect(view.items.every((item) => item.fulfillmentOffers === undefined)).toBe(true);
    });
  });
});
