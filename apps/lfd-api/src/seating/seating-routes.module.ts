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
import { EraseCelebrationHandler } from "./service/application/erase-celebration.js";
import { EraseGuestAllergiesHandler } from "./service/application/erase-guest-allergies.js";
import { GetSeatingAllergyOptionsHandler } from "./service/application/get-allergy-options.js";
import { GetServiceSheetHandler } from "./service/application/get-service-sheet.js";
import { RecordCelebrationHandler } from "./service/application/record-celebration.js";
import { RecordGuestAllergiesHandler } from "./service/application/record-guest-allergies.js";
import { ServiceDesk } from "./service/application/service-desk.js";
import { SweepServiceDataHandler } from "./service/application/sweep-service-data.js";
import { BookingCelebrationRepository } from "./service/domain/ports/booking-celebration.repository.js";
import { GuestAllergiesRepository } from "./service/domain/ports/guest-allergies.repository.js";
import { ServiceDataEraser } from "./service/domain/ports/service-data.eraser.js";
import { ServiceDataReader } from "./service/domain/ports/service-data.reader.js";
import { SeatingAllergiesController } from "./service/http/seating-allergies.controller.js";
import { SeatingServiceController } from "./service/http/seating-service.controller.js";
import { ServiceDataSweepController } from "./service/http/service-data-sweep.controller.js";
import { PrismaBookingCelebrationRepository } from "./service/infrastructure/prisma-booking-celebration.repository.js";
import { PrismaGuestAllergiesRepository } from "./service/infrastructure/prisma-guest-allergies.repository.js";
import { PrismaServiceDataEraser } from "./service/infrastructure/prisma-service-data.eraser.js";
import { PrismaServiceDataReader } from "./service/infrastructure/prisma-service-data.reader.js";
import { SeatingWalls } from "./shared/application/seating-walls.js";

/**
 * Les salles, les plans et le service. `SeatingApplications`, `SeatingJournal` et
 * la liste des allergènes viennent de la racine.
 */
@Module({
  controllers: [
    SeatingRoomsController,
    SeatingPlansController,
    SeatingPlacementsController,
    SeatingServiceController,
    SeatingAllergiesController,
    ServiceDataSweepController,
  ],
  providers: [
    { provide: SeatingRoomRepository, useClass: PrismaSeatingRoomRepository },
    { provide: SeatingRoomReader, useClass: PrismaSeatingRoomReader },
    { provide: SeatingPlanRepository, useClass: PrismaSeatingPlanRepository },
    { provide: SeatingPlanReader, useClass: PrismaSeatingPlanReader },
    { provide: GuestAllergiesRepository, useClass: PrismaGuestAllergiesRepository },
    { provide: BookingCelebrationRepository, useClass: PrismaBookingCelebrationRepository },
    { provide: ServiceDataReader, useClass: PrismaServiceDataReader },
    { provide: ServiceDataEraser, useClass: PrismaServiceDataEraser },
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
    ServiceDesk,
    GetServiceSheetHandler,
    GetSeatingAllergyOptionsHandler,
    RecordGuestAllergiesHandler,
    EraseGuestAllergiesHandler,
    RecordCelebrationHandler,
    EraseCelebrationHandler,
    SweepServiceDataHandler,
  ],
})
export class SeatingRoutesModule {}
