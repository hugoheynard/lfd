import { Module } from "@nestjs/common";

import { AddSeatingTableHandler } from "./plan/application/add-table.js";
import { ChangeSeatingTableHandler } from "./plan/application/change-table.js";
import { ConfigureSeatingPlanHandler } from "./plan/application/configure-plan.js";
import { DetachSeatingBookingHandler } from "./plan/application/detach-booking.js";
import { FormSeatingPartyHandler } from "./plan/application/form-party.js";
import { GetSeatingPlanHandler } from "./plan/application/get-plan.js";
import { LockSeatingPartyHandler } from "./plan/application/lock-party.js";
import { MoveSeatingGuestHandler } from "./plan/application/move-guest.js";
import { OpenSeatingPlanHandler } from "./plan/application/open-plan.js";
import { PlaceSeatingBookingsHandler } from "./plan/application/place-bookings.js";
import { PlanDesk } from "./plan/application/plan-desk.js";
import { ReleaseSeatingBookingsHandler } from "./plan/application/release-bookings.js";
import { RemoveSeatingTableHandler } from "./plan/application/remove-table.js";
import { SeatingPlanReader } from "./plan/domain/ports/seating-plan.reader.js";
import { SeatingPlanRepository } from "./plan/domain/ports/seating-plan.repository.js";
import { SeatingPlacementsController } from "./plan/http/seating-placements.controller.js";
import { SeatingPlansController } from "./plan/http/seating-plans.controller.js";
import { PrismaSeatingPlanReader } from "./plan/infrastructure/prisma-seating-plan.reader.js";
import { PrismaSeatingPlanRepository } from "./plan/infrastructure/prisma-seating-plan.repository.js";
import { ArchiveSeatingRoomHandler } from "./room/application/archive-room.js";
import { CorrectSeatingRoomHandler } from "./room/application/correct-room.js";
import { DrawSeatingRoomHandler } from "./room/application/draw-room.js";
import { GetSeatingRoomHandler } from "./room/application/get-room.js";
import { ListSeatingRoomsHandler } from "./room/application/list-rooms.js";
import { RestoreSeatingRoomHandler } from "./room/application/restore-room.js";
import { RoomDesk } from "./room/application/room-desk.js";
import { SeatingRoomReader } from "./room/domain/ports/seating-room.reader.js";
import { SeatingRoomRepository } from "./room/domain/ports/seating-room.repository.js";
import { SeatingRoomsController } from "./room/http/seating-rooms.controller.js";
import { PrismaSeatingRoomReader } from "./room/infrastructure/prisma-seating-room.reader.js";
import { PrismaSeatingRoomRepository } from "./room/infrastructure/prisma-seating-room.repository.js";
import { SeatingWalls } from "./shared/application/seating-walls.js";

/** Les salles et les plans. `SeatingApplications` et `SeatingJournal` viennent de la racine. */
@Module({
  controllers: [SeatingRoomsController, SeatingPlansController, SeatingPlacementsController],
  providers: [
    { provide: SeatingRoomRepository, useClass: PrismaSeatingRoomRepository },
    { provide: SeatingRoomReader, useClass: PrismaSeatingRoomReader },
    { provide: SeatingPlanRepository, useClass: PrismaSeatingPlanRepository },
    { provide: SeatingPlanReader, useClass: PrismaSeatingPlanReader },
    SeatingWalls,
    RoomDesk,
    PlanDesk,
    ListSeatingRoomsHandler,
    GetSeatingRoomHandler,
    DrawSeatingRoomHandler,
    CorrectSeatingRoomHandler,
    ArchiveSeatingRoomHandler,
    RestoreSeatingRoomHandler,
    GetSeatingPlanHandler,
    OpenSeatingPlanHandler,
    ConfigureSeatingPlanHandler,
    AddSeatingTableHandler,
    ChangeSeatingTableHandler,
    RemoveSeatingTableHandler,
    PlaceSeatingBookingsHandler,
    MoveSeatingGuestHandler,
    ReleaseSeatingBookingsHandler,
    FormSeatingPartyHandler,
    LockSeatingPartyHandler,
    DetachSeatingBookingHandler,
  ],
})
export class SeatingRoutesModule {}
