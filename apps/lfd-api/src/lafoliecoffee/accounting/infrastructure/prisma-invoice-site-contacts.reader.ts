import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { InvoiceSiteContactsReader } from "../domain/ports/invoice-site-contacts.reader.js";
import type { NoticeAddress } from "../domain/services/collection-notice-recipient.js";
import { soleSiteOf } from "../domain/services/invoice-notice-recipients.js";

/**
 * Le site dont la pièce ne porte que les bons (`orders.company_id`,
 * `soleSiteOf`), puis ses adresses de facturation : contacts `billing`
 * (`company_contacts`) et membres `billing` (`memberships` → `users.email`).
 * Tables du compte client et de la commande, dans le même bloc `b2b` : une
 * lecture, jamais une écriture.
 */
@Injectable()
export class PrismaInvoiceSiteContactsReader extends InvoiceSiteContactsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async billingContactsOf(
    orderIds: readonly string[],
    payerCompanyId: string,
  ): Promise<readonly NoticeAddress[]> {
    if (orderIds.length === 0) {
      return [];
    }
    // Tous les bons, ceux sans société compris : un seul bon d'ailleurs suffit
    // à ce que la pièce ne parte à aucun site.
    const orders = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: { companyId: true },
    });
    if (orders.length !== new Set(orderIds).size) {
      return [];
    }
    const siteId = soleSiteOf(
      orders.map((order) => order.companyId),
      payerCompanyId,
    );
    if (siteId === null) {
      return [];
    }
    const contacts = await this.prisma.companyContact.findMany({
      where: { companyId: siteId, role: "billing" },
      orderBy: [{ companyId: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: { id: true, email: true },
    });
    const members = await this.prisma.membership.findMany({
      where: { companyId: siteId, role: "billing" },
      orderBy: [{ companyId: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: { user: { select: { id: true, email: true } } },
    });
    return [
      ...contacts.map((contact) => ({ id: `contact:${contact.id}`, email: contact.email })),
      ...members.map((member) => ({ id: `user:${member.user.id}`, email: member.user.email })),
    ];
  }
}
