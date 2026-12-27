import { companyContactModeSchema } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ACCOUNT_FACTS } from "../domain/events/account-facts.js";
import {
  NotedContactReader,
  type StoredNotedContact,
} from "../domain/ports/noted-contact.reader.js";

const COMPANY_SUBJECT = "company";

const contactPayloadSchema = z.object({ mode: companyContactModeSchema, date: z.string() });

/** Un contact noté vit au journal, sans table : il se relit là, avec son annulation. */
@Injectable()
export class PrismaNotedContactReader extends NotedContactReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(companyId: string, contactId: string): Promise<StoredNotedContact | null> {
    const rows = await this.prisma.activityEvent.findMany({
      where: {
        subjectType: COMPANY_SUBJECT,
        subjectId: companyId,
        OR: [
          { type: ACCOUNT_FACTS.companyContacted, id: contactId },
          {
            type: ACCOUNT_FACTS.companyContactWithdrawn,
            payload: { path: ["notedContactId"], equals: contactId },
          },
        ],
      },
      select: { id: true, type: true, payload: true },
    });
    const noted = rows.find((row) => row.type === ACCOUNT_FACTS.companyContacted);
    const contact = contactPayloadSchema.safeParse(noted?.payload);
    return contact.success ? { id: contactId, ...contact.data, withdrawn: rows.length > 1 } : null;
  }
}
