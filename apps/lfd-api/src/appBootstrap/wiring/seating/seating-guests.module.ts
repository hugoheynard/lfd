import { Global, Module } from "@nestjs/common";

import { SeatingModule } from "../../../seating/seating.module.js";

/**
 * **Le plan de table, donné à qui reconnaît ses clients.** Le bloc déclare et
 * tient `seating/channels/guests/` ; Folie Event l'injecte sans importer son
 * module — la figure d'`AllergenChoicesModule`.
 */
@Global()
@Module({ imports: [SeatingModule], exports: [SeatingModule] })
export class SeatingGuestsModule {}
