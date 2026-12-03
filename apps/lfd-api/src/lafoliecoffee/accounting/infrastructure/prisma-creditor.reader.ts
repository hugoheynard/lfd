import { Injectable } from "@nestjs/common";

import { CreditorAccountOf } from "../../../legal-entities/channels/readings/creditor-account-of.js";
import { EntitiesInService } from "../../../legal-entities/channels/readings/entities-in-service.js";
import {
  PrintableIdentity,
  type PrintableIdentityView,
} from "../../../legal-entities/channels/readings/printable-identity.js";
import { IssuerSettings } from "../../../invoicing/channels/readings/issuer-settings.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { CreditorSnapshot } from "../domain/creditor-snapshot.js";
import {
  LegalEntityNotFoundError,
  SeveralIssuersError,
} from "../domain/errors/accounting-errors.js";
import { CreditorReader } from "../domain/ports/creditor.reader.js";
import { creditorSnapshotOf } from "../domain/services/entity-composition.js";
import { loadEntitySettings } from "./entity-settings-rows.js";

/**
 * Adaptateur de l'émetteur figé.
 *
 * Deux issues à distinguer, et l'adaptateur n'en tranche qu'une : entité
 * **inconnue** ⇒ `null` (l'identifiant est faux, c'est un bug d'appelant) ;
 * entité connue mais inutilisable ⇒ `EntityCannotCollectError`, levée par la
 * composition sur ce que la société a nommé (la fiche est à compléter, c'est
 * un geste humain).
 *
 * L'instantané se compose de l'identité et du compte créancier, lus au canal
 * de la société, et de la facturation et des réglages du prélèvement de
 * l'entité, lus ici — tous dans l'unité de travail de l'appelant
 * (`plan-legal-entities.md`, § 4.3).
 */
@Injectable()
export class PrismaCreditorReader extends CreditorReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly issuerSettings: IssuerSettings,
    private readonly identities: PrintableIdentity,
    private readonly creditors: CreditorAccountOf,
    private readonly inService: EntitiesInService,
  ) {
    super();
  }

  async snapshot(legalEntityId: string): Promise<CreditorSnapshot | null> {
    const identity = await this.identities.of(legalEntityId);
    return identity === null ? null : this.compose(identity);
  }

  async soleIssuer(): Promise<CreditorSnapshot | null> {
    // La liste entière, jamais la première : c'est la deuxième entité qui porte
    // toute l'information, et un émetteur choisi « au hasard » nommerait le
    // mauvais créancier sur un papier signé.
    const actives = await this.inService.list();
    if (actives.length === 0) {
      return null;
    }
    if (actives.length > 1) {
      throw new SeveralIssuersError(actives.length);
    }
    return this.compose(actives[0]!);
  }

  private async compose(identity: PrintableIdentityView): Promise<CreditorSnapshot> {
    const creditor = await this.creditors.of(identity.id);
    if (creditor === null) {
      throw new LegalEntityNotFoundError(identity.id);
    }
    const { issuer, collection } = (
      await loadEntitySettings(this.prisma, this.issuerSettings, [identity.id])
    )(identity.id);
    return creditorSnapshotOf(identity, creditor, issuer, collection);
  }
}
