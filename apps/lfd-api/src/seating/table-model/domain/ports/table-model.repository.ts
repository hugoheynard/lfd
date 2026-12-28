import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import type { TableModel } from "../entities/table-model.js";

/** Le port d'écriture. Le lieu du modèle lu passe ensuite le mur, chez l'appelant. */
export abstract class TableModelRepository {
  /** Le modèle, sa ligne verrouillée jusqu'à la fin du geste. */
  abstract load(id: string): Promise<TableModel | null>;

  abstract save(model: TableModel, ticket: WriteTicket): Promise<void>;
}
