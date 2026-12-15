import { Injectable } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { PostStockMovementsCommand } from "../../ledger/application/post-stock-movements.js";
import type {
  StockPostingLine,
  StockPostingSource,
} from "../../ledger/domain/stock-posting-line.js";
import { StockPostings } from "../domain/ports/stock-postings.js";

/**
 * L'écriture au registre par la porte unique du stock. L'unité de travail de
 * `PostStockMovementsHandler` rejoint celle de l'appelant : la consommation
 * et les sorties partent ensemble, ou rien ne part.
 */
@Injectable()
export class BusStockPostings extends StockPostings {
  constructor(private readonly commands: CommandBus) {
    super();
  }

  post(source: StockPostingSource, lines: readonly StockPostingLine[]): Promise<void> {
    return this.commands.execute<PostStockMovementsCommand, void>(
      new PostStockMovementsCommand(source, lines),
    );
  }
}
