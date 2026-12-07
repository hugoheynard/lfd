import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { HolderTransferRaceLostError } from "../domain/errors/holder-transfer-errors.js";
import {
  CompanyOwnershipTransfer,
  type OwnershipTransferOutcome,
} from "../domain/ports/company-ownership-transfer.js";

/** Le rôle que garde l'ancien détenteur : il reste gestionnaire de la société. */
const FORMER_HOLDER_ROLE = "admin";

/**
 * Adaptateur Prisma du transfert de détention.
 *
 * 🔴 **L'ordre des deux `UPDATE` est imposé.** L'index unique partiel
 * `memberships_one_owner` n'est pas `DEFERRABLE` : Postgres le vérifie à chaque
 * instruction, pas à la validation. Promouvoir la cible d'abord ferait deux
 * détenteurs le temps d'une instruction, et l'index la refuserait. On
 * rétrograde donc l'ancien, PUIS on promeut le nouveau.
 */
@Injectable()
export class PrismaCompanyOwnershipTransfer extends CompanyOwnershipTransfer {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async transferOwnership(
    companyId: string,
    fromUserId: string,
    toUserId: string,
  ): Promise<OwnershipTransferOutcome> {
    const demoted = await this.prisma.membership.updateMany({
      where: { companyId, userId: fromUserId, role: "owner" },
      data: { role: FORMER_HOLDER_ROLE },
    });
    if (demoted.count !== 1) {
      return this.alreadyDoneOrLost(companyId, toUserId);
    }
    await this.promote(companyId, toUserId);
    await this.alignFormerHolderCard(companyId, fromUserId);
    return "done";
  }

  /**
   * L'ancien ne détient plus : un geste identique est passé (la cible détient),
   * ou un autre a confié la société ailleurs — course perdue.
   */
  private async alreadyDoneOrLost(
    companyId: string,
    toUserId: string,
  ): Promise<OwnershipTransferOutcome> {
    const target = await this.prisma.membership.findFirst({
      where: { companyId, userId: toUserId, role: "owner" },
      select: { id: true },
    });
    if (target === null) {
      throw new HolderTransferRaceLostError(companyId);
    }
    return "already_done";
  }

  /**
   * La cible doit être rattachée (l'ouverture d'accès vient de le faire). Une
   * ligne absente, ou un second détenteur apparu entre-temps (refus de
   * l'index), est une course perdue : la levée annule la rétrogradation.
   */
  private async promote(companyId: string, toUserId: string): Promise<void> {
    let promoted: { readonly count: number };
    try {
      promoted = await this.prisma.membership.updateMany({
        where: { companyId, userId: toUserId, role: { not: "owner" } },
        data: { role: "owner" },
      });
    } catch (error) {
      if (readField(error, "code") === "P2002") {
        throw new HolderTransferRaceLostError(companyId);
      }
      throw error;
    }
    if (promoted.count !== 1) {
      throw new HolderTransferRaceLostError(companyId);
    }
  }

  /**
   * La carte du carnet qui porte l'adresse de l'ancien détenteur, s'il en a une
   * en `owner`, suit son rattachement : le rôle affiché et les droits réels
   * restent les mêmes. L'égalité se tranche sur la forme normalisée, jamais par
   * un motif (`ILIKE` n'échappe pas `_`).
   */
  private async alignFormerHolderCard(companyId: string, fromUserId: string): Promise<void> {
    const former = await this.prisma.user.findUnique({
      where: { id: fromUserId },
      select: { email: true },
    });
    if (former === null) {
      return;
    }
    const cards = await this.prisma.companyContact.findMany({
      where: { companyId, role: "owner" },
      select: { id: true, email: true },
    });
    const target = normalizeEmail(former.email);
    const ids = cards.filter((card) => normalizeEmail(card.email) === target).map((c) => c.id);
    if (ids.length === 0) {
      return;
    }
    await this.prisma.companyContact.updateMany({
      where: { companyId, id: { in: ids }, role: "owner" },
      data: { role: FORMER_HOLDER_ROLE },
    });
  }
}

/** Forme de comparaison d'une adresse : la casse et les blancs ne font pas une autre boîte. */
function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Une propriété d'un objet d'erreur — sans assertion, et sans supposer sa forme. */
function readField(source: unknown, key: string): unknown {
  return typeof source === "object" && source !== null ? Reflect.get(source, key) : undefined;
}
