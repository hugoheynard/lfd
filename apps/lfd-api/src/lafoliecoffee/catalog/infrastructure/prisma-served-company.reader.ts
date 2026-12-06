import { Injectable } from "@nestjs/common";

import { WriteSignal } from "../../../platform/cache/write-signal.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { MemoScope } from "../../../platform/request-memo/request-memo.js";
import { readServedCompany } from "../../shared/company-standing/infrastructure/read-reservation-holders.js";
import { ServedCompanyReader, type ServedCompany } from "../domain/ports/served-company.reader.js";

/**
 * Les lecteurs du catalogue d'une même requête (devis, suggestions, rayon)
 * demandent chacun la société servie : la mémoire de requête la lit une fois.
 * La réponse est gelée, elle est partagée entre eux.
 */
const SERVED_COMPANIES = new MemoScope<ServedCompany | null>("catalog.served-company");

/** La requête partagée, derrière le port de la fabrique du lecteur. */
@Injectable()
export class PrismaServedCompanyReader extends ServedCompanyReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly writes: WriteSignal,
  ) {
    super();
  }

  servedOf(companyId: string): Promise<ServedCompany | null> {
    return SERVED_COMPANIES.read(companyId, this.writes.writesInRequest(), async () =>
      deepFrozen(await readServedCompany(this.prisma, companyId)),
    );
  }
}

/** Gèle `value` et tout ce qu'elle contient. */
function deepFrozen<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    for (const inner of Object.values(value)) {
      deepFrozen(inner);
    }
    Object.freeze(value);
  }
  return value;
}
