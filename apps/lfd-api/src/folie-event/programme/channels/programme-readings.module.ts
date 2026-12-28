import { Module } from "@nestjs/common";

import { ScopedCompanyWalls } from "../access/application/scoped-company-walls.js";
import { CompanyScopes } from "../access/domain/ports/company-scopes.js";
import { PrismaCompanyScopes } from "../access/infrastructure/prisma-company-scopes.js";
import { PrismaEventNotices } from "../event/infrastructure/prisma-event-notices.js";
import { PrismaEventLocks } from "../event/infrastructure/prisma-event-locks.js";
import { PrismaDoorSessions } from "../event/infrastructure/prisma-door-sessions.js";
import { PrismaEventTicketTypes } from "../event/infrastructure/prisma-event-ticket-types.js";
import { PrismaOfferQuotas } from "../event/infrastructure/prisma-offer-quotas.js";
import { PrismaOpenSessions } from "../event/infrastructure/prisma-open-sessions.js";
import { PrismaPublishedEvents } from "../event/infrastructure/prisma-published-events.js";
import { PrismaSeatingSessions } from "../event/infrastructure/prisma-seating-sessions.js";
import { PrismaSeatingSourceSessions } from "../event/infrastructure/prisma-seating-source-sessions.js";
import { PrismaVenueCompanies } from "../venue/infrastructure/prisma-venue-companies.js";
import { PrismaTransferRules } from "../event/infrastructure/prisma-transfer-rules.js";
import { PrismaResaleRules } from "../event/infrastructure/prisma-resale-rules.js";
import { CompanyWalls } from "./company-walls.js";
import { DoorSessions } from "./door-sessions.js";
import { EventLocks } from "./event-locks.js";
import { EventNotices } from "./event-notices.js";
import { EventTicketTypes } from "./event-ticket-types.js";
import { OfferQuotas } from "./offer-quotas.js";
import { OpenSessions } from "./open-sessions.js";
import { PublishedEvents } from "./published-events.js";
import { SeatingSessions } from "./seating-sessions.js";
import { SeatingSourceSessions } from "./seating-source-sessions.js";
import { PrismaWeekSessions } from "../event/infrastructure/prisma-week-sessions.js";
import { EventAttendances } from "../spaces/application/event-attendances.js";
import { ResolvedEventSpaces } from "../spaces/application/resolved-event-spaces.js";
import { SpaceHolders } from "../spaces/domain/ports/space-holders.js";
import { PrismaSpaceHolders } from "../spaces/infrastructure/prisma-space-holders.js";
import { EventSpaces } from "./event-spaces.js";
import { WeekSessions } from "./week-sessions.js";
import { PublishedTermsInForce } from "../legal/infrastructure/published-terms-in-force.js";
import { TermsInForce } from "./terms-in-force.js";
import { VenueCompanies } from "./venue-companies.js";
import { ResaleRules } from "./resale-rules.js";
import { TransferRules } from "./transfer-rules.js";

/**
 * Les lectures du programme, branchées pour qui les importe : ses routes
 * publiques, et la billetterie — le mur entre sociétés compris. Un module à
 * part du module du programme, qui lit lui-même la billetterie : deux modules
 * qui s'importeraient l'un l'autre ne se construiraient pas.
 */
@Module({
  providers: [
    { provide: OpenSessions, useClass: PrismaOpenSessions },
    { provide: PublishedEvents, useClass: PrismaPublishedEvents },
    { provide: OfferQuotas, useClass: PrismaOfferQuotas },
    { provide: EventNotices, useClass: PrismaEventNotices },
    { provide: TransferRules, useClass: PrismaTransferRules },
    { provide: ResaleRules, useClass: PrismaResaleRules },
    { provide: EventTicketTypes, useClass: PrismaEventTicketTypes },
    { provide: DoorSessions, useClass: PrismaDoorSessions },
    { provide: SeatingSessions, useClass: PrismaSeatingSessions },
    { provide: SeatingSourceSessions, useClass: PrismaSeatingSourceSessions },
    { provide: VenueCompanies, useClass: PrismaVenueCompanies },
    { provide: WeekSessions, useClass: PrismaWeekSessions },
    { provide: TermsInForce, useClass: PublishedTermsInForce },
    EventAttendances,
    { provide: SpaceHolders, useClass: PrismaSpaceHolders },
    { provide: EventSpaces, useClass: ResolvedEventSpaces },
    { provide: EventLocks, useClass: PrismaEventLocks },
    { provide: CompanyScopes, useClass: PrismaCompanyScopes },
    { provide: CompanyWalls, useClass: ScopedCompanyWalls },
  ],
  exports: [
    OpenSessions,
    PublishedEvents,
    OfferQuotas,
    EventNotices,
    TransferRules,
    ResaleRules,
    EventTicketTypes,
    DoorSessions,
    SeatingSessions,
    SeatingSourceSessions,
    VenueCompanies,
    WeekSessions,
    EventSpaces,
    EventLocks,
    CompanyWalls,
    TermsInForce,
  ],
})
export class ProgrammeReadingsModule {}
