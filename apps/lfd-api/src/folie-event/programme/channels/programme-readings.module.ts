import { Module } from "@nestjs/common";

import { PrismaOpenSessions } from "../event/infrastructure/prisma-open-sessions.js";
import { PrismaPublishedEvents } from "../event/infrastructure/prisma-published-events.js";
import { OpenSessions } from "./open-sessions.js";
import { PublishedEvents } from "./published-events.js";

/**
 * Les lectures du programme, branchées pour qui les importe : ses routes
 * publiques, et la billetterie. Un module à part du module du programme, qui
 * lit lui-même la billetterie : deux modules qui s'importeraient l'un l'autre
 * ne se construiraient pas.
 */
@Module({
  providers: [
    { provide: OpenSessions, useClass: PrismaOpenSessions },
    { provide: PublishedEvents, useClass: PrismaPublishedEvents },
  ],
  exports: [OpenSessions, PublishedEvents],
})
export class ProgrammeReadingsModule {}
