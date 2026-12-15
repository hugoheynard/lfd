import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { VariantByBarcodeReader } from "../../channels/variant-by-barcode.reader.js";
import { Gtin } from "../domain/value-objects/gtin.js";

/**
 * Le lot entier en une requête, par SKU ou par `gtin_key`. La clé est `NULL`
 * pour une déclinaison supprimée : son code-barres ne désigne plus rien.
 */
@Injectable()
export class PrismaVariantByBarcodeReader extends VariantByBarcodeReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async skusByCode(codes: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (codes.length === 0) {
      return new Map();
    }
    const keys = new Map(
      codes.flatMap((code) => {
        const gtin = Gtin.read(code);
        return gtin === null ? [] : [[code, gtin.key] as const];
      }),
    );
    const rows = await this.prisma.folieShopVariant.findMany({
      where: {
        status: { not: "deleted" },
        OR: [{ sku: { in: [...codes] } }, { gtinKey: { in: [...new Set(keys.values())] } }],
      },
      select: { sku: true, gtinKey: true },
    });
    const skus = new Set(rows.map((row) => row.sku));
    const byKey = new Map(rows.map((row) => [row.gtinKey, row.sku]));
    return new Map(
      codes.flatMap((code) => {
        const sku = skus.has(code) ? code : byKey.get(keys.get(code) ?? "");
        return sku === undefined ? [] : [[code, sku] as const];
      }),
    );
  }
}
