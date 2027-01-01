import { Injectable } from "@nestjs/common";

import { EntityRecords } from "../../../legal-entities/channels/readings/entity-records.js";
import { IssuerSettings } from "../../../invoicing/channels/readings/issuer-settings.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { readPace } from "../../../platform/database/read-pace.js";
import { LegalEntityReader, type LegalEntityRecord } from "../domain/ports/legal-entity.reader.js";
import { loadEntitySettings } from "./entity-settings-rows.js";
import { toLegalEntityRecord } from "./legal-entity-record.js";

/**
 * La fiche d'écran, **composée par l'application** (`plan-legal-entities.md`,
 * § 3 et § 9 bis b) : la fiche de la société, lue au canal (`EntityRecords`),
 * plus ce qui est à l'application — la facturation de l'entité, le gel de son
 * préfixe (une facture existe), ce qui lui manque pour facturer, les réglages
 * de son prélèvement. C'est la seule à pouvoir tout lire.
 */
@Injectable()
export class ComposedLegalEntityReader extends LegalEntityReader {
  constructor(
    private readonly records: EntityRecords,
    private readonly prisma: PrismaService,
    private readonly issuerSettings: IssuerSettings,
  ) {
    super();
  }

  async list(): Promise<readonly LegalEntityRecord[]> {
    const records = await this.records.list();
    const settingsOf = await loadEntitySettings(
      this.prisma,
      this.issuerSettings,
      records.map((record) => record.id),
    );
    return records.map((record) => {
      const { issuer, collection } = settingsOf(record.id);
      return toLegalEntityRecord(record, issuer, collection);
    });
  }

  async byId(id: string): Promise<LegalEntityRecord | null> {
    const start = readPace();
    const [record, settingsOf] = await Promise.all([
      start(() => this.records.of(id)),
      start(() => loadEntitySettings(this.prisma, this.issuerSettings, [id])),
    ]);
    if (record === null) {
      return null;
    }
    const { issuer, collection } = settingsOf(id);
    return toLegalEntityRecord(record, issuer, collection);
  }
}
