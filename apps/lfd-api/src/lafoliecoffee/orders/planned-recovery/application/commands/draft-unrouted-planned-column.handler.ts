import {
  instantToLocal,
  orderDraftPayloadSchema,
  type OrderDraftPayload,
  type UnroutedPlannedColumnDrafted,
} from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../../platform/time/clock.js";
import {
  type UnroutedMissedColumn,
  UnroutedMissedColumns,
} from "../../../../../recurring/channels/commerce/index.js";
import { StaffAuthorDirectory } from "../../../../../staff/directory/domain/staff-author-directory.js";
import {
  OrderDraftAlreadyOpenError,
  UnroutedPlannedColumnNotFoundError,
} from "../../domain/errors/planned-recovery-errors.js";
import { CompanyDisplayNamesReader } from "../../domain/ports/company-display-names.reader.js";
import { OrderDraftOpening } from "../../domain/ports/order-draft-opening.js";
import { DraftUnroutedPlannedColumnCommand } from "./draft-unrouted-planned-column.command.js";

/**
 * **Reprendre en saisie**
 * (`documentation/commandes/planificateur/plan-reprise-commande-sans-creneau.md`, § 3.2) :
 * relit la colonne par la lecture que le planificateur publie (manquée sans
 * mode ni heure, jour à venir), puis **crée** le brouillon de saisie de sa
 * société — articles, jour, acheteur et colonne reprise. Le mode et l'heure
 * restent à choisir avec le client.
 *
 * Un brouillon déjà en place est refusé, nommé : la création est atomique, et
 * le nom de la société et de l'auteur ne se lisent qu'après le refus, pour
 * le dire.
 */
@CommandHandler(DraftUnroutedPlannedColumnCommand)
export class DraftUnroutedPlannedColumnHandler implements ICommandHandler<
  DraftUnroutedPlannedColumnCommand,
  UnroutedPlannedColumnDrafted
> {
  constructor(
    private readonly columns: UnroutedMissedColumns,
    private readonly drafts: OrderDraftOpening,
    private readonly companies: CompanyDisplayNamesReader,
    private readonly staff: StaffAuthorDirectory,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {UnroutedPlannedColumnNotFoundError} la colonne n'est plus à reprendre.
   * @throws {OrderDraftAlreadyOpenError} la société a déjà une saisie en cours.
   */
  async execute(command: DraftUnroutedPlannedColumnCommand): Promise<UnroutedPlannedColumnDrafted> {
    const today = instantToLocal(this.clock.now()).day;
    const column = await this.columns.one(command.columnId, today);
    if (column === null) {
      throw new UnroutedPlannedColumnNotFoundError(command.columnId);
    }
    const outcome = await this.drafts.open(column.companyId, draftOf(column), command.staffUserId);
    if (outcome.kind === "taken") {
      throw await this.alreadyOpen(column.companyId, outcome.savedByStaffId);
    }
    return { companyId: column.companyId };
  }

  private async alreadyOpen(
    companyId: string,
    savedByStaffId: string | null,
  ): Promise<OrderDraftAlreadyOpenError> {
    const names = await this.companies.namesOf([companyId]);
    const authors = await this.staff.identify([savedByStaffId]);
    return new OrderDraftAlreadyOpenError(
      companyId,
      names.get(companyId) ?? companyId,
      authors.nameOf(savedByStaffId),
    );
  }
}

/**
 * Le brouillon d'une colonne : ses articles, son jour, son acheteur et la
 * colonne elle-même ; le reste prend les défauts d'un brouillon neuf.
 */
function draftOf(column: UnroutedMissedColumn): OrderDraftPayload {
  return orderDraftPayloadSchema.parse({
    buyerUserId: column.buyerUserId,
    requestedDeliveryDate: column.serviceDay,
    lines: column.lines.map((line) => ({ sku: line.sku, quantity: line.quantity })),
    plannedColumnId: column.columnId,
  });
}
