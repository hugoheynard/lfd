import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Supplier, type SupplierDetails } from "../domain/entities/supplier.js";
import { SupplierNameHolders } from "../domain/ports/supplier-name-holders.js";
import { SupplierRepository } from "../domain/ports/supplier.repository.js";
import { SUPPLIER_FACTS, SUPPLIER_SUBJECT } from "../domain/supplier-facts.js";
import { assertNameFree } from "./supplier-support.js";

export class DeclareSupplierCommand {
  constructor(
    readonly details: SupplierDetails,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Déclare un fournisseur et rend son identifiant (`plan-stock.md`, § 4.1).
 * Le nom est vérifié libre parmi les fournisseurs en service avant
 * l'écriture ; le double clic est tenu par la clé d'intention, scellée dans
 * la transaction.
 */
@CommandHandler(DeclareSupplierCommand)
export class DeclareSupplierHandler implements ICommandHandler<DeclareSupplierCommand, string> {
  constructor(
    private readonly suppliers: SupplierRepository,
    private readonly names: SupplierNameHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DeclareSupplierCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.supplier.declare",
        subject: intentSubject("folie-shop-supplier", command.details),
      },
      CREATED_ID_REPLAY,
      async (seal) => {
        const supplier = Supplier.declare({ id: this.ids.next(), ...command.details });
        await this.uow.run(async () => {
          await assertNameFree(this.names, supplier);
          await this.suppliers.save(supplier);
          const { countryCode, currencyCode } = supplier.toPersistence();
          await this.journal.append({
            type: SUPPLIER_FACTS.declared,
            subjectType: SUPPLIER_SUBJECT,
            subjectId: supplier.id,
            payload: { subjectLabel: supplier.name, countryCode, currencyCode },
          });
          await seal(supplier.id);
        });
        return supplier.id;
      },
    );
  }
}
