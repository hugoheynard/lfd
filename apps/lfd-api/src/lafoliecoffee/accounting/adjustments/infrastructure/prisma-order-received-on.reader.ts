import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { OrderReceivedOnReader } from "../domain/ports/order-received-on.reader.js";

/** `AAAA-MM-JJ`. */
const DAY_LENGTH = 10;

/** Une lecture par clé primaire ; la colonne est un `date`, lu à minuit UTC. */
@Injectable()
export class PrismaOrderReceivedOnReader extends OrderReceivedOnReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async receivedOn(orderId: string): Promise<string | null | undefined> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { receivedOn: true },
    });
    if (row === null) {
      return undefined;
    }
    return row.receivedOn === null ? null : row.receivedOn.toISOString().slice(0, DAY_LENGTH);
  }
}
