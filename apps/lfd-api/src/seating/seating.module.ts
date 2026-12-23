import { Module } from "@nestjs/common";
import { RouterModule } from "@nestjs/core";

import { SeatingRoutesModule } from "./seating-routes.module.js";

/**
 * **Le plan de table** — un système à part, que toute application peut brancher
 * (`documentation/folie-event/plan-de-table.md`, § 9). Il ne connaît ni billet,
 * ni soirée, ni société : l'application en répond par `channels/subjects/`.
 *
 * Il exporte `channels/guests/`, et rien d'autre : ce qu'une application fait pour
 * son client une fois reconnu.
 *
 * Son préfixe `/seating` le garde extractible, comme la Folie Shop.
 */
@Module({
  imports: [
    SeatingRoutesModule,
    RouterModule.register([{ path: "seating", children: [SeatingRoutesModule] }]),
  ],
  exports: [SeatingRoutesModule],
})
export class SeatingModule {}
