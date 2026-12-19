import type { Provider, Type } from "@nestjs/common";

import { GetEventReportHandler } from "./application/get-event-report.js";
import { EventReportReader } from "./domain/ports/event-report.reader.js";
import { AdminEventReportController } from "./http/admin-event-report.controller.js";
import { PrismaEventReportReader } from "./infrastructure/prisma-event-report.reader.js";

/** **Le bilan d'un événement** (`plan-e5.md`, § 6.5) : une lecture, rangée à part. */
export const REPORT_CONTROLLERS: readonly Type[] = [AdminEventReportController];

export const REPORT_PROVIDERS: readonly Provider[] = [
  { provide: EventReportReader, useClass: PrismaEventReportReader },
  GetEventReportHandler,
];
