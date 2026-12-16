import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { WebSource } from "../domain/entities/web-source.js";
import {
  SellingSourcesReader,
  type OnlinePlace,
  type SellingSource,
  type ShopSource,
} from "../domain/ports/selling-sources.reader.js";

const byName = (a: { readonly name: string; readonly id: string }, b: typeof a): number =>
  a.name.localeCompare(b.name, "fr") || compareCodes(a.id, b.id);

@Injectable()
export class PrismaSellingSourcesReader extends SellingSourcesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async open(): Promise<readonly SellingSource[]> {
    const rows = await this.prisma.folieShopStockLocation.findMany({
      where: { status: "active", kind: { in: ["online", "shop"] } },
      select: { id: true, name: true, kind: true, webSource: true },
    });
    const sorted = [...rows].sort(byName);
    const online = sorted
      .filter(({ kind }) => kind === "online")
      .map(({ id, name }) => ({
        ...{ id, name, kind: "online" as const },
        ...{ pickup: false, shipping: true, safetyStock: 0 },
      }));
    const shops = sorted
      .flatMap(({ id, name, kind, webSource }) =>
        kind === "shop" && webSource !== null && (webSource.pickup || webSource.shipping)
          ? [{ id, name, webSource }]
          : [],
      )
      .sort((a, b) => a.webSource.priority - b.webSource.priority)
      .map(({ id, name, webSource: { pickup, shipping, safetyStock } }) => ({
        ...{ id, name, kind: "shop" as const },
        ...{ pickup, shipping, safetyStock },
      }));
    return [...online, ...shops];
  }

  async shops(): Promise<readonly ShopSource[]> {
    const rows = await this.prisma.folieShopStockLocation.findMany({
      where: { status: "active", kind: "shop" },
      select: { id: true, name: true, webSource: true },
    });
    return [...rows].sort(byName).map(({ id, name, webSource }) => {
      const { pickup, shipping, priority, safetyStock } =
        webSource ?? WebSource.closed(id).settings;
      return {
        ...{ locationId: id, locationName: name },
        ...{ pickup, shipping, priority, safetyStock },
      };
    });
  }

  onlineHostedBy(warehouseId: string): Promise<OnlinePlace | null> {
    return this.prisma.folieShopStockLocation.findFirst({
      where: { hostedInId: warehouseId, kind: "online", status: "active" },
      select: { id: true, name: true },
    });
  }
}
