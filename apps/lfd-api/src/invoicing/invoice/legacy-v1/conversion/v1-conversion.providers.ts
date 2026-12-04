import { ApplyV1ConversionHandler } from "./application/commands/apply-v1-conversion.handler.js";
import { OpenV1ConversionHandler } from "./application/commands/open-v1-conversion.handler.js";
import { RunV1ConversionDryRunHandler } from "./application/commands/run-v1-conversion-dry-run.handler.js";
import { ArchivedV1LogoHandler } from "./application/queries/archived-v1-logo.handler.js";
import { V1ConversionJournalHandler } from "./application/queries/v1-conversion-journal.handler.js";
import { V1ConversionStateHandler } from "./application/queries/v1-conversion-state.handler.js";
import { ConvertV1Invoices } from "./convert-v1.js";
import { ArchivedV1Logos } from "./domain/ports/archived-v1-logos.js";
import { V1BodyConverter } from "./domain/ports/v1-body-converter.js";
import { V1ConversionJournalReader } from "./domain/ports/v1-conversion-journal.reader.js";
import { V1ConversionRunRepository } from "./domain/ports/v1-conversion-run.repository.js";
import { V1ConversionStateReader } from "./domain/ports/v1-conversion-state.reader.js";
import { V1PieceProver } from "./domain/ports/v1-piece-prover.js";
import { AdminV1ConversionController } from "./http/admin-v1-conversion.controller.js";
import { PrismaArchivedV1Logos } from "./infrastructure/prisma-archived-v1-logos.js";
import { PrismaV1ConversionJournalReader } from "./infrastructure/prisma-v1-conversion-journal.reader.js";
import { PrismaV1ConversionRunRepository } from "./infrastructure/prisma-v1-conversion-run.repository.js";
import { PrismaV1ConversionStateReader } from "./infrastructure/prisma-v1-conversion-state.reader.js";
import { V1ConversionWriter } from "./v1-conversion-writer.js";

/**
 * **La conversion des pièces v1, montée dans le bloc** — et nulle part
 * ailleurs : aucun `*.module.ts` hors de `invoicing/` ne la branche, et
 * `V1BodyConverter` n'a qu'un appelant, le handler de la conversion
 * (`v1-conversion-single-path.spec.ts`). Retirée avec elle.
 */
export const V1_CONVERSION_CONTROLLERS = [AdminV1ConversionController];

export const V1_CONVERSION_PROVIDERS = [
  { provide: V1PieceProver, useClass: ConvertV1Invoices },
  { provide: V1BodyConverter, useClass: V1ConversionWriter },
  { provide: V1ConversionRunRepository, useClass: PrismaV1ConversionRunRepository },
  { provide: V1ConversionStateReader, useClass: PrismaV1ConversionStateReader },
  { provide: V1ConversionJournalReader, useClass: PrismaV1ConversionJournalReader },
  { provide: ArchivedV1Logos, useClass: PrismaArchivedV1Logos },
  OpenV1ConversionHandler,
  RunV1ConversionDryRunHandler,
  ApplyV1ConversionHandler,
  V1ConversionStateHandler,
  V1ConversionJournalHandler,
  ArchivedV1LogoHandler,
];
