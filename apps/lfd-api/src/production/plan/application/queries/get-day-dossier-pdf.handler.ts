import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import { DeliveryNotesBornReader } from "../../../channels/commerce/index.js";
import type { ProductionDay } from "../../../day/index.js";

import { ProductionDayRepository } from "../../../day/index.js";
import { ServiceDay } from "../../../day/index.js";
import { ProductionPaperArchive, type ProductionPaper } from "../../../shared/print/index.js";
import { ProductionPaperRenderer, dayDossierSlotOf } from "../services/production-paper.service.js";
import { closedSnapshotOf } from "../services/production-paper-slots.js";
import { DossierDeliveryNotesPendingError } from "../../domain/errors/dossier-delivery-notes-errors.js";
import { type DossierSelection, partsOf } from "../../domain/services/day-dossier-selection.js";
import { GetDayDossierPdfQuery } from "./get-day-dossier-pdf.query.js";

/**
 * Le dossier du jour — refusé tant que la journée n'est pas arrêtée : il se lit
 * dans ce qu'elle a figé, et c'est ce papier-là qui part au fournil.
 *
 * Entier, il est archivé au premier tirage et relu ensuite. Une **sélection**
 * (des parties, des rayons, des commandes) se tire du même dossier figé, mais
 * n'est ni archivée ni lue dans l'archive : l'exemplaire rangé est le papier
 * complet de l'arrêt, et un extrait rangé à sa place le ferait mentir.
 *
 * Le dossier entier n'est pas tiré tant qu'une commande n'a pas son BL :
 * l'abonné du commerce les fait naître après l'arrêt, en différé, et un
 * dossier tiré entre-temps sortait sans BL sans le dire. L'e-mail obéit à la
 * même règle (`ensureDeliveryNotesBorn`). Une fois rangé, il est relu sans
 * cette lecture ; réglé sans BL, il ne les attend pas. Un extrait qui demande les BL obéit à la même règle ; un
 * extrait sans BL se tire tout de suite. Les commandes rangées au tableau des
 * retraits particuliers n'impriment pas leur BL : rien ne les attend.
 *
 * @throws {DossierDeliveryNotesPendingError} des BL ne sont pas encore nés.
 */
@QueryHandler(GetDayDossierPdfQuery)
export class GetDayDossierPdfHandler implements IQueryHandler<
  GetDayDossierPdfQuery,
  ProductionPaper
> {
  constructor(
    private readonly days: ProductionDayRepository,
    private readonly renderer: ProductionPaperRenderer,
    private readonly archive: ProductionPaperArchive,
    private readonly notes: DeliveryNotesBornReader,
  ) {}

  async execute(query: GetDayDossierPdfQuery): Promise<ProductionPaper> {
    const day = await this.days.load(ServiceDay.of(query.serviceDay));
    const slot = dayDossierSlotOf(day);
    if (await this.renderer.isHouseDossier(query.selection)) {
      return this.archive.storedOr(slot, async () => {
        if ((await this.renderer.houseParts()).has("deliveryNotes")) {
          await this.ensureNotesBorn(day, query.selection);
        }
        return this.renderer.dossierOf(day);
      });
    }
    // Tiré d'abord : une sélection fausse est refusée pour ce qu'elle est.
    const { bytes } = await this.renderer.dossierOf(day, query.selection);
    const parts = partsOf(query.selection, await this.renderer.houseParts());
    if (parts.has("deliveryNotes")) {
      await this.ensureNotesBorn(day, query.selection);
    }
    return { bytes, fileName: slot.fileName.replace(/\.pdf$/u, "-extrait.pdf") };
  }

  /** Les BL que ce tirage imprime — pas ceux des commandes du tableau des retraits particuliers. */
  private async ensureNotesBorn(day: ProductionDay, selection: DossierSelection): Promise<void> {
    const orderIds = await this.renderer.noteOrderIdsOf(closedSnapshotOf(day).orders, selection);
    const missing = await this.notes.withoutNote(orderIds);
    if (missing.length > 0) {
      throw new DossierDeliveryNotesPendingError(missing.length);
    }
  }
}
