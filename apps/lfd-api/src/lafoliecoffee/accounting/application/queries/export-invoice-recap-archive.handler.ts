import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { CustomerDocumentStore } from "../../../../platform/storage/customer-document-store.js";
import { InvoicePeriodsReader } from "../../domain/ports/invoice-periods.reader.js";
import { InvoiceRecapReader } from "../../domain/ports/invoice-recap.reader.js";
import { StoredZipWriter } from "../../domain/ports/stored-zip-writer.js";
import { archivePieces } from "../../domain/services/invoice-archive.js";
import {
  archiveCandidateOf,
  archiveOf,
  type InvoiceArchive,
  readArchiveEntries,
} from "../invoice-archive-support.js";
import { fileNamesOf, fileStemOf, monthBounds } from "../invoice-recap-support.js";
import { ExportInvoiceRecapArchiveQuery } from "./issued-invoice-queries.js";

/**
 * Le zip des pièces cochées du récap d'un mois, `factures-AAMM.zip` : chaque
 * PDF sous le nom que le récap affiche (numéroté sur le mois entier, pour
 * qu'une sélection partielle garde les mêmes noms). Chaque PDF est relu et
 * vérifié avant qu'un octet parte : entier, ou un refus qui nomme les pièces
 * en cause (inconnues du mois, PDF pas encore rendu, empreinte fausse).
 */
@QueryHandler(ExportInvoiceRecapArchiveQuery)
export class ExportInvoiceRecapArchiveHandler implements IQueryHandler<
  ExportInvoiceRecapArchiveQuery,
  InvoiceArchive
> {
  constructor(
    private readonly recap: InvoiceRecapReader,
    private readonly periods: InvoicePeriodsReader,
    private readonly store: CustomerDocumentStore,
    private readonly zip: StoredZipWriter,
  ) {}

  async execute(query: ExportInvoiceRecapArchiveQuery): Promise<InvoiceArchive> {
    const { fromDay, toDay } = monthBounds(query.month);
    const read = await this.recap.issuedBetween(fromDay, toDay);
    const periods = await this.periods.periodsOf(read.map(({ invoice }) => invoice.id));
    const names = fileNamesOf(
      read.map(({ invoice, tradeName }) =>
        fileStemOf(invoice, tradeName, periods.get(invoice.id) ?? null),
      ),
    );
    const nameById = new Map(read.map(({ invoice }, index) => [invoice.id, names[index]]));
    const pieces = archivePieces(
      read.map(({ invoice }) => archiveCandidateOf(invoice)),
      { by: "ids", ids: query.invoiceIds },
    );
    const entries = await readArchiveEntries(this.store, pieces);
    const named = entries.map((entry, index) => {
      const id = pieces[index]?.id;
      return { ...entry, name: (id === undefined ? undefined : nameById.get(id)) ?? entry.name };
    });
    return archiveOf(recapArchiveName(query.month), this.zip.write(named));
  }
}

/** `2026-09` → `factures-2609.zip`. */
export function recapArchiveName(month: string): string {
  return `factures-${month.slice(2, 4)}${month.slice(5, 7)}.zip`;
}
