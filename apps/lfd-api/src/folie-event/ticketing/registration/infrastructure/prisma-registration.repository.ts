import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { RegistrationRepository } from "../domain/ports/registration.repository.js";
import type { RegistrationLanguage } from "../domain/registrant.js";
import { Registration } from "../domain/registration.js";

const LANGUAGES: readonly RegistrationLanguage[] = ["fr", "en"];

@Injectable()
export class PrismaRegistrationRepository extends RegistrationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byRequestId(requestId: string): Promise<Registration | null> {
    const row = await this.prisma.folieEventRegistration.findUnique({ where: { requestId } });
    if (row === null) {
      return null;
    }
    const language = LANGUAGES.find((candidate) => candidate === row.language);
    if (language === undefined) {
      throw new CorruptedRecordError("folie_event.registration.language");
    }
    return Registration.restore({ ...row, language });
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
