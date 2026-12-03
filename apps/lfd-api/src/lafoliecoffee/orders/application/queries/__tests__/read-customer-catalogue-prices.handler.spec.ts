import type { StandingCompanyStatus } from "../../../../shared/company-standing/domain/company-standing.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { RecognisedShelf } from "../../../../catalog/application/recognised-shelf.service.js";
import {
  HEAD,
  SHELF_NOW,
  SITE,
  shelfComputation,
} from "../../../../catalog/application/__tests__/recognised-shelf-fixture.js";
import { resilientAround } from "../../../../catalog/application/__tests__/shelf-cache-doubles.js";
import {
  ServedCompanyReader,
  type ServedCompany,
} from "../../../../catalog/domain/ports/served-company.reader.js";
import { NoShopShelfCache } from "../../../../catalog/infrastructure/no-shop-shelf-cache.js";
import { OrderCompanyNotFoundError } from "../../../domain/errors/order-errors.js";
import {
  StaffEntryCompanyArchivedError,
  StaffEntryCompanyClosedError,
} from "../../../domain/errors/staff-entry-company-closed.error.js";
import type { ShopCatalogueView, ShopItemView } from "@lfd/contracts";

import {
  cataloguePricesOf,
  ReadCustomerCataloguePricesHandler,
  ReadCustomerCataloguePricesQuery,
} from "../read-customer-catalogue-prices.js";

const UNKNOWN = "co_unknown";
const CLOSED = "co_closed";
/** Une société active, mais supprimée : fermée comme une résiliée. */
const ARCHIVED = "co_archived";

/** Les sociétés connues de la saisie : une inconnue rend `null`. */
class GivenCompanies extends ServedCompanyReader {
  constructor(private readonly statuses: ReadonlyMap<string, StandingCompanyStatus>) {
    super();
  }

  servedOf(companyId: string): Promise<ServedCompany | null> {
    const status = this.statuses.get(companyId);
    return Promise.resolve(
      status === undefined
        ? null
        : {
            status,
            archivedAt: companyId === ARCHIVED ? new Date(0) : null,
            holders: { companyId, activePrincipalId: null },
            principalId: null,
            menu: null,
          },
    );
  }
}

function rig() {
  const computation = shelfComputation();
  const clock = new FixedClock(SHELF_NOW);
  const shelf = new RecognisedShelf(
    computation.pricing,
    resilientAround(new NoShopShelfCache()).resilient,
    clock,
  );
  const companies = new GivenCompanies(
    new Map<string, StandingCompanyStatus>([
      [HEAD, "active"],
      [SITE, "active"],
      [CLOSED, "terminated"],
      [ARCHIVED, "active"],
    ]),
  );
  return {
    handler: new ReadCustomerCataloguePricesHandler(companies, shelf, clock),
    shelf,
    computation,
  };
}

describe("ReadCustomerCataloguePricesHandler — le catalogue au prix du client", () => {
  it.each([
    [UNKNOWN, OrderCompanyNotFoundError],
    [CLOSED, StaffEntryCompanyClosedError],
    [ARCHIVED, StaffEntryCompanyArchivedError],
  ])("refuse %s sans lire le rayon", async (companyId, refusal) => {
    const { handler, computation } = rig();
    await expect(
      handler.execute(new ReadCustomerCataloguePricesQuery(companyId)),
    ).rejects.toBeInstanceOf(refusal);
    expect(computation.catalog.reads).toBe(0);
  });

  it.each([HEAD, SITE])(
    "reprend TOUT le rayon reconnu de %s, au prix qu'il paierait, daté",
    async (companyId) => {
      const { handler, shelf } = rig();
      const table = await handler.execute(new ReadCustomerCataloguePricesQuery(companyId));
      const view = await shelf.read(companyId);

      expect(table.at).toBe(SHELF_NOW.toISOString());
      expect(table.audience).toBe("pro");
      expect(table.items.map((item) => item.sku).sort()).toEqual(
        view.items.map((item) => item.sku).sort(),
      );
      for (const item of table.items) {
        const shelved = view.items.find((candidate) => candidate.sku === item.sku);
        expect(item.unitPriceMillicents).toBe(shelved?.unitPriceMillicents);
        expect(item.name).toBe(shelved?.name);
      }
    },
  );

  it("barre le tarif d'un article négocié, et laisse `null` un article au tarif", async () => {
    const { handler } = rig();
    const table = await handler.execute(new ReadCustomerCataloguePricesQuery(HEAD));
    expect(table.items.some((item) => item.catalogPriceMillicents !== null)).toBe(true);
    expect(table.items.some((item) => item.catalogPriceMillicents === null)).toBe(true);
  });
});

describe("cataloguePricesOf", () => {
  function item(sku: string, shelfId: string, extra: Partial<ShopItemView> = {}): ShopItemView {
    return {
      sku,
      name: `Article ${sku}`,
      note: null,
      description: null,
      image: null,
      thumbnail: null,
      unitPriceMillicents: 100_000,
      unitPriceTtcCents: 106,
      vatRatePercent: 5.5,
      shelfId,
      isFeatured: false,
      audience: "pro",
      ...extra,
    };
  }

  it("range par rayon, garde l'ordre d'affichage, et dit les promotions et l'unité", () => {
    const view: ShopCatalogueView = {
      shelves: [
        { id: "s2", name: "Viennoiseries", position: 2 },
        { id: "s1", name: "Pains", position: 1 },
      ],
      items: [
        item("B", "s2", { promotionNames: ["Fête du croissant"], catalogPriceMillicents: 120_000 }),
        item("A", "s1", { saleUnit: "weight", minQuantity: 3 }),
        item("C", "s1"),
      ],
      operations: [],
    };

    const rows = cataloguePricesOf(view);

    expect(rows.map((row) => [row.sku, row.shelfName])).toEqual([
      ["A", "Pains"],
      ["C", "Pains"],
      ["B", "Viennoiseries"],
    ]);
    expect(rows[0]).toMatchObject({ saleUnit: "weight", minQuantity: 3, promotionNames: [] });
    expect(rows[2]).toMatchObject({
      promotionNames: ["Fête du croissant"],
      catalogPriceMillicents: 120_000,
    });
    expect(rows[1]).toMatchObject({
      saleUnit: "piece",
      minQuantity: null,
      catalogPriceMillicents: null,
    });
  });
});
