import { Global, Module } from "@nestjs/common";

import { FolieEventSeatingApplication } from "../../../folie-event/ticketing/seating/application/folie-event-seating-application.js";
import { FolieEventTicketingModule } from "../../../folie-event/ticketing/ticketing.module.js";
import {
  RegisteredSeatingApplications,
  SeatingApplications,
} from "../../../seating/channels/subjects/index.js";

/**
 * **Les applications du plan de table, reliées**
 * (`documentation/folie-event/plan-de-table.md`, § 9) — la figure de
 * `CardPaymentFeedModule`. Le bloc DÉCLARE ce qu'il demande, Folie Event y
 * répond, et seule la racine connaît les deux. Une application de plus = un
 * élément de plus dans la liste.
 *
 * `@Global` : `seating/` ne peut importer aucune application.
 */
@Global()
@Module({
  imports: [FolieEventTicketingModule],
  providers: [
    {
      provide: SeatingApplications,
      useFactory: (folieEvent: FolieEventSeatingApplication): SeatingApplications =>
        new RegisteredSeatingApplications([folieEvent]),
      inject: [FolieEventSeatingApplication],
    },
  ],
  exports: [SeatingApplications],
})
export class SeatingApplicationsModule {}
