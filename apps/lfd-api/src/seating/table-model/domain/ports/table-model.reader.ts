import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { TableModelSnapshot } from "../entities/table-model.js";

export abstract class TableModelReader {
  /** Les modèles d'un lieu, archivés compris, ceux en service d'abord. */
  abstract inPlace(place: SeatingRef): Promise<readonly TableModelSnapshot[]>;
}
