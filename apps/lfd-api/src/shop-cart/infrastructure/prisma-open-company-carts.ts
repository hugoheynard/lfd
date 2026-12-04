import { shopCartPayloadSchema } from "@lfd/contracts";
import { Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import {
  OPEN_COMPANY_CARTS_LIMIT,
  OpenCompanyCarts,
  type OpenCompanyCart,
} from "../channels/commerce/open-company-carts.js";

/**
 * `OpenCompanyCarts` sur `cart.shop_carts`.
 *
 * Le filtre « au moins une ligne » se pose en base (`payload.lines` différent
 * d'un tableau vide) pour que la borne compte des paniers montrables ; le
 * contenu repasse ensuite par `shopCartPayloadSchema`, comme à la relecture du
 * client. Un panier illisible est journalisé par son identifiant et écarté :
 * une ligne abîmée ne doit pas fermer l'écran sur les autres.
 */
@Injectable()
export class PrismaOpenCompanyCarts extends OpenCompanyCarts {
  private readonly logger = new Logger(PrismaOpenCompanyCarts.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(): Promise<readonly OpenCompanyCart[]> {
    const rows = await this.prisma.shopCart.findMany({
      where: { companyId: { not: null }, NOT: { payload: { path: ["lines"], equals: [] } } },
      select: { id: true, userId: true, companyId: true, payload: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: OPEN_COMPANY_CARTS_LIMIT,
    });
    const carts: OpenCompanyCart[] = [];
    for (const row of rows) {
      const parsed = shopCartPayloadSchema.safeParse(row.payload);
      if (!parsed.success) {
        this.logger.warn(`Panier ${row.id} illisible, écarté de la liste du staff.`);
        continue;
      }
      if (row.companyId === null || parsed.data.lines.length === 0) {
        continue;
      }
      carts.push({
        cartId: row.id,
        userId: row.userId,
        companyId: row.companyId,
        lines: parsed.data.lines,
        savedAt: row.updatedAt,
      });
    }
    return carts;
  }
}
