import { Injectable } from "@nestjs/common";

import { reachesAudience } from "../../catalog/domain/operation-access.js";
import { ReceivedOperationsReader } from "../../catalog/domain/ports/received-operations.reader.js";
import { ChosenOperationReader } from "../domain/ports/chosen-operation.reader.js";
import type { ChosenOperation } from "../domain/public-operation-choice.js";

/** L'opération choisie, lue au catalogue retirées comprises : le refus dit laquelle et pourquoi. */
@Injectable()
export class CatalogBackedChosenOperationReader extends ChosenOperationReader {
  constructor(private readonly operations: ReceivedOperationsReader) {
    super();
  }

  async find(key: string): Promise<ChosenOperation | null> {
    const found = (await this.operations.list()).find(({ received }) => received.key === key);
    return found === undefined
      ? null
      : {
          name: found.received.name.fr,
          archived: found.withdrawnAt !== null,
          hidden: found.hidden,
          reachesPublic: reachesAudience(found.received, "public"),
        };
  }
}
