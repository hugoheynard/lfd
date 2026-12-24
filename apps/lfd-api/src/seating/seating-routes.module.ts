import { Module } from "@nestjs/common";

import { CarrySeatingPlanHandler } from "./carry/application/carry-plan.js";
import { CarriedServiceData } from "./carry/domain/ports/carried-service-data.js";
import { PrismaCarriedServiceData } from "./carry/infrastructure/prisma-carried-service-data.js";
import {
  GuestSeatsReader,
  SeatingCelebrations,
  SeatingGuestAnswers,
  SeatingInvitations,
  SeatingTableReader,
} from "./channels/guests/index.js";
import { CodedInvitations } from "./guests/application/coded-invitations.js";
import { PlaceSpaces } from "./channels/places/index.js";
import { GuestPlans } from "./guests/application/guest-plans.js";
import { OwnAnswers } from "./guests/application/own-answers.js";
import { OwnCelebrations } from "./guests/application/own-celebrations.js";
import { PlannedGuestSeatsReader } from "./guests/application/planned-guest-seats.reader.js";
import { PlannedTableReader } from "./guests/application/planned-table.reader.js";
import { AnswerDatesReader } from "./guests/domain/ports/answer-dates.reader.js";
import { PUBLIC_ANSWERS_OPEN, PublicAnswersPolicy } from "./guests/domain/public-answers.js";
import { PrismaAnswerDatesReader } from "./guests/infrastructure/prisma-answer-dates.reader.js";
import { DecidePartyRequestHandler } from "./joining/application/decide-party-request.js";
import { PartyRequestDesk } from "./joining/application/party-request-desk.js";
import { BookingCodeRepository } from "./joining/domain/ports/booking-code.repository.js";
import { PartyCodes } from "./joining/domain/ports/party-codes.js";
import { PartyRequestReader } from "./joining/domain/ports/party-request.reader.js";
import { PartyRequestRepository } from "./joining/domain/ports/party-request.repository.js";
import { PrismaBookingCodeRepository } from "./joining/infrastructure/prisma-booking-code.repository.js";
import { PrismaPartyRequestReader } from "./joining/infrastructure/prisma-party-request.reader.js";
import { PrismaPartyRequestRepository } from "./joining/infrastructure/prisma-party-request.repository.js";
import { RandomPartyCodes } from "./joining/infrastructure/random-party-codes.js";
import { AddSeatingTableHandler } from "./plan/application/add-table.js";
import { ChangeSeatingTableHandler } from "./plan/application/change-table.js";
import { ConfigureSeatingPlanHandler } from "./plan/application/configure-plan.js";
import { DetachSeatingBookingHandler } from "./plan/application/detach-booking.js";
import { FormSeatingPartyHandler } from "./plan/application/form-party.js";
import { GetSeatingPlanHandler } from "./plan/application/get-plan.js";
import { LockSeatingPartyHandler } from "./plan/application/lock-party.js";
import { LockedPlans } from "./plan/application/locked-plans.js";
import { MoveSeatingGuestHandler } from "./plan/application/move-guest.js";
import { OpenSeatingPlanHandler } from "./plan/application/open-plan.js";
import { PlaceSeatingBookingsHandler } from "./plan/application/place-bookings.js";
import { PlanDesk } from "./plan/application/plan-desk.js";
import { ReleaseSeatingBookingsHandler } from "./plan/application/release-bookings.js";
import { AddSeatingSpaceHandler } from "./plan/application/add-space.js";
import { LayOutSeatingSpaceHandler } from "./plan/application/lay-out-space.js";
import { MoveSeatingSpaceHandler } from "./plan/application/move-space.js";
import { RemoveSeatingSpaceHandler } from "./plan/application/remove-space.js";
import { RoomCopier } from "./plan/application/room-copier.js";
import { SeatingSpacesController } from "./plan/http/seating-spaces.controller.js";
import { RemoveSeatingTableHandler } from "./plan/application/remove-table.js";
import { SeatingPlanReader } from "./plan/domain/ports/seating-plan.reader.js";
import { SeatingPlanRepository } from "./plan/domain/ports/seating-plan.repository.js";
import { SeatingPlanSnapshots } from "./plan/domain/ports/seating-plan-snapshots.js";
import { SeatingPlacementsController } from "./plan/http/seating-placements.controller.js";
import { SeatingPlansController } from "./plan/http/seating-plans.controller.js";
import { PrismaSeatingPlanReader } from "./plan/infrastructure/prisma-seating-plan.reader.js";
import { PrismaSeatingPlanRepository } from "./plan/infrastructure/prisma-seating-plan.repository.js";
import { PrismaSeatingPlanSnapshots } from "./plan/infrastructure/prisma-seating-plan-snapshots.js";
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
import { PrismaPlaceSpaces } from "./room/infrastructure/prisma-place-spaces.js";
import { PrismaSeatingRoomReader } from "./room/infrastructure/prisma-seating-room.reader.js";
import { PrismaSeatingRoomRepository } from "./room/infrastructure/prisma-seating-room.repository.js";
import { EraseCelebrationHandler } from "./service/application/erase-celebration.js";
import { EraseGuestAllergiesHandler } from "./service/application/erase-guest-allergies.js";
import { GetSeatingAllergyOptionsHandler } from "./service/application/get-allergy-options.js";
import { GetServiceSheetHandler } from "./service/application/get-service-sheet.js";
import { RecordCelebrationHandler } from "./service/application/record-celebration.js";
import { RecordGuestAllergiesHandler } from "./service/application/record-guest-allergies.js";
import { ServiceDesk } from "./service/application/service-desk.js";
import { ServiceShelves } from "./service/application/service-shelves.js";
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
import { ArchiveSeatingSetupHandler } from "./setup/application/archive-setup.js";
import { CorrectSeatingSetupHandler } from "./setup/application/correct-setup.js";
import { DrawSeatingSetupHandler } from "./setup/application/draw-setup.js";
import { GetSeatingSetupHandler } from "./setup/application/get-setup.js";
import { ListSeatingSetupsHandler } from "./setup/application/list-setups.js";
import { RestoreSeatingSetupHandler } from "./setup/application/restore-setup.js";
import { SetupDesk } from "./setup/application/setup-desk.js";
import { SeatingSetupReader } from "./setup/domain/ports/seating-setup.reader.js";
import { SeatingSetupRepository } from "./setup/domain/ports/seating-setup.repository.js";
import { SeatingRoomSetupsController } from "./setup/http/seating-room-setups.controller.js";
import { SeatingSetupsController } from "./setup/http/seating-setups.controller.js";
import { PrismaSeatingSetupReader } from "./setup/infrastructure/prisma-seating-setup.reader.js";
import { PrismaSeatingSetupRepository } from "./setup/infrastructure/prisma-seating-setup.repository.js";
import { AddSeatingTableModelHandler } from "./table-model/application/add-table-model.js";
import { ArchiveSeatingTableModelHandler } from "./table-model/application/archive-table-model.js";
import { CorrectSeatingTableModelHandler } from "./table-model/application/correct-table-model.js";
import { ListSeatingTableModelsHandler } from "./table-model/application/list-table-models.js";
import { RestoreSeatingTableModelHandler } from "./table-model/application/restore-table-model.js";
import { TableModelDesk } from "./table-model/application/table-model-desk.js";
import { TableModelReader } from "./table-model/domain/ports/table-model.reader.js";
import { TableModelRepository } from "./table-model/domain/ports/table-model.repository.js";
import { SeatingTableModelsController } from "./table-model/http/seating-table-models.controller.js";
import { PrismaTableModelReader } from "./table-model/infrastructure/prisma-table-model.reader.js";
import { PrismaTableModelRepository } from "./table-model/infrastructure/prisma-table-model.repository.js";

/**
 * Les salles, leurs mises en place, les plans et le service. `SeatingApplications`, `SeatingJournal` et
 * la liste des allergènes viennent de la racine.
 */
@Module({
  controllers: [
    SeatingRoomsController,
    SeatingRoomSetupsController,
    SeatingSetupsController,
    SeatingTableModelsController,
    SeatingPlansController,
    SeatingSpacesController,
    SeatingPlacementsController,
    SeatingServiceController,
    SeatingAllergiesController,
    ServiceDataSweepController,
  ],
  providers: [
    { provide: SeatingRoomRepository, useClass: PrismaSeatingRoomRepository },
    { provide: SeatingRoomReader, useClass: PrismaSeatingRoomReader },
    { provide: SeatingSetupRepository, useClass: PrismaSeatingSetupRepository },
    { provide: SeatingSetupReader, useClass: PrismaSeatingSetupReader },
    { provide: PlaceSpaces, useClass: PrismaPlaceSpaces },
    { provide: TableModelRepository, useClass: PrismaTableModelRepository },
    { provide: TableModelReader, useClass: PrismaTableModelReader },
    { provide: SeatingPlanRepository, useClass: PrismaSeatingPlanRepository },
    { provide: SeatingPlanReader, useClass: PrismaSeatingPlanReader },
    { provide: GuestAllergiesRepository, useClass: PrismaGuestAllergiesRepository },
    { provide: BookingCelebrationRepository, useClass: PrismaBookingCelebrationRepository },
    { provide: ServiceDataReader, useClass: PrismaServiceDataReader },
    { provide: ServiceDataEraser, useClass: PrismaServiceDataEraser },
    { provide: SeatingPlanSnapshots, useClass: PrismaSeatingPlanSnapshots },
    { provide: BookingCodeRepository, useClass: PrismaBookingCodeRepository },
    { provide: PartyRequestRepository, useClass: PrismaPartyRequestRepository },
    { provide: PartyRequestReader, useClass: PrismaPartyRequestReader },
    { provide: PartyCodes, useClass: RandomPartyCodes },
    { provide: CarriedServiceData, useClass: PrismaCarriedServiceData },
    { provide: AnswerDatesReader, useClass: PrismaAnswerDatesReader },
    { provide: PublicAnswersPolicy, useValue: new PublicAnswersPolicy(PUBLIC_ANSWERS_OPEN) },
    { provide: SeatingInvitations, useClass: CodedInvitations },
    { provide: SeatingTableReader, useClass: PlannedTableReader },
    { provide: SeatingGuestAnswers, useClass: OwnAnswers },
    { provide: SeatingCelebrations, useClass: OwnCelebrations },
    { provide: GuestSeatsReader, useClass: PlannedGuestSeatsReader },
    SeatingWalls,
    GuestPlans,
    RoomDesk,
    PlanDesk,
    LockedPlans,
    CarrySeatingPlanHandler,
    PartyRequestDesk,
    DecidePartyRequestHandler,
    ListSeatingRoomsHandler,
    GetSeatingRoomHandler,
    DrawSeatingRoomHandler,
    CorrectSeatingRoomHandler,
    ArchiveSeatingRoomHandler,
    RestoreSeatingRoomHandler,
    SetupDesk,
    ListSeatingSetupsHandler,
    GetSeatingSetupHandler,
    DrawSeatingSetupHandler,
    CorrectSeatingSetupHandler,
    ArchiveSeatingSetupHandler,
    RestoreSeatingSetupHandler,
    TableModelDesk,
    ListSeatingTableModelsHandler,
    AddSeatingTableModelHandler,
    CorrectSeatingTableModelHandler,
    ArchiveSeatingTableModelHandler,
    RestoreSeatingTableModelHandler,
    GetSeatingPlanHandler,
    OpenSeatingPlanHandler,
    ConfigureSeatingPlanHandler,
    AddSeatingTableHandler,
    ChangeSeatingTableHandler,
    RemoveSeatingTableHandler,
    RoomCopier,
    AddSeatingSpaceHandler,
    LayOutSeatingSpaceHandler,
    MoveSeatingSpaceHandler,
    RemoveSeatingSpaceHandler,
    PlaceSeatingBookingsHandler,
    MoveSeatingGuestHandler,
    ReleaseSeatingBookingsHandler,
    FormSeatingPartyHandler,
    LockSeatingPartyHandler,
    DetachSeatingBookingHandler,
    ServiceShelves,
    ServiceDesk,
    GetServiceSheetHandler,
    GetSeatingAllergyOptionsHandler,
    RecordGuestAllergiesHandler,
    EraseGuestAllergiesHandler,
    RecordCelebrationHandler,
    EraseCelebrationHandler,
    SweepServiceDataHandler,
  ],
  exports: [
    PlaceSpaces,
    SeatingInvitations,
    SeatingTableReader,
    SeatingGuestAnswers,
    SeatingCelebrations,
    GuestSeatsReader,
  ],
})
export class SeatingRoutesModule {}
