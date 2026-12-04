import type { ShopCartPayload } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { CompanyCartEmptying } from "../channels/commerce/company-cart-emptying.js";

const EMPTY_PAYLOAD: ShopCartPayload = { lines: [] };

/**
 * `CompanyCartEmptying` sur `cart.shop_carts` : une seule écriture conditionnée
 * sur la société non vide, pour qu'un panier perso ne soit jamais touché.
 */
@Injectable()
export class PrismaCompanyCartEmptying extends CompanyCartEmptying {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async empty(cartId: string): Promise<boolean> {
    const { count } = await this.prisma.shopCart.updateMany({
      where: { id: cartId, companyId: { not: null } },
      data: { payload: EMPTY_PAYLOAD },
    });
    return count > 0;
  }
}
