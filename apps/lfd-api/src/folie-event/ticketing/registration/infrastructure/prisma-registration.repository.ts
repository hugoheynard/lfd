import { Injectable } from "@nestjs/common";

import type { FolieEventRegistration as RegistrationRow } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { RegistrationRepository } from "../domain/ports/registration.repository.js";
import type { RegistrationLanguage } from "../domain/registrant.js";
import { Registration } from "../domain/registration.js";

const LANGUAGES: readonly RegistrationLanguage[] = ["fr", "en"];

function restored(row: RegistrationRow): Registration {
  const language = LANGUAGES.find((candidate) => candidate === row.language);
  if (language === undefined) {
    throw new CorruptedRecordError("folie_event.registration.language");
  }
  return Registration.restore({ ...row, language });
}

@Injectable()
export class PrismaRegistrationRepository extends RegistrationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byRequestId(requestId: string): Promise<Registration | null> {
    const row = await this.prisma.folieEventRegistration.findUnique({ where: { requestId } });
    return row === null ? null : restored(row);
  }

  async load(registrationId: string): Promise<Registration | null> {
    const row = await this.prisma.folieEventRegistration.findUnique({
      where: { id: registrationId },
    });
    return row === null ? null : restored(row);
  }

  async saveReminder(registration: Registration): Promise<boolean> {
    const { id, remindedAt } = registration.snapshot();
    if (remindedAt === null) {
      return false;
    }
    const { count } = await this.prisma.folieEventRegistration.updateMany({
      where: { id, remindedAt: null },
      data: { remindedAt },
    });
    return count === 1;
  }

  /** `ON CONFLICT DO NOTHING` : une demande partie deux fois n'écrit qu'une ligne. */
  async add(registration: Registration): Promise<boolean> {
    const { count } = await this.prisma.folieEventRegistration.createMany({
      data: [registration.snapshot()],
      skipDuplicates: true,
    });
    return count === 1;
  }
}
