import type { Buffer } from "node:buffer";

import { Logger } from "@nestjs/common";

import type { EntityLogo } from "../../../legal-entities/channels/readings/entity-logo.js";
import type {
  PrintableIdentity,
  PrintableIdentityView,
} from "../../../legal-entities/channels/readings/printable-identity.js";
import type { DocumentStore } from "../../../platform/storage/document-store.js";
import type { InvoiceIssuerSettings } from "../domain/entities/invoice-issuer-settings.js";
import {
  InvoiceIssuerMissingError,
  LegalEntityNotFoundError,
} from "../domain/errors/issuer-errors.js";
import type { InvoiceIssuerSettingsRepository } from "../domain/ports/invoice-issuer-settings.repository.js";

/** L'identité de la société, lue par son canal, ou un refus en 404 qui nomme l'identifiant. */
export async function identityOrFail(
  identities: PrintableIdentity,
  legalEntityId: string,
): Promise<PrintableIdentityView> {
  const identity = await identities.of(legalEntityId);
  if (identity === null) {
    throw new LegalEntityNotFoundError(legalEntityId);
  }
  return identity;
}

/**
 * La facturation d'une entité dont l'existence est déjà établie, ou un refus
 * **nommé** : une entité sans sa ligne n'a ni préfixe ni mentions à inventer.
 */
export async function loadIssuerOrFail(
  issuers: InvoiceIssuerSettingsRepository,
  legalEntityId: string,
): Promise<InvoiceIssuerSettings> {
  const issuer = await issuers.load(legalEntityId);
  if (issuer === null) {
    throw new InvoiceIssuerMissingError(legalEntityId);
  }
  return issuer;
}

const logger = new Logger("EntityLogo");

/**
 * Les octets du logo de la société, ou `null`, lus au moment de rendre. Une
 * clé en base sans objet au stockage ne se fabrique pas par le produit : on
 * sert l'absence, et on le dit — le seul symptôme visible autrement est un
 * logo qui manque sur une pièce.
 */
export async function readEntityLogo(
  logos: EntityLogo,
  store: DocumentStore,
  legalEntityId: string,
): Promise<Buffer | null> {
  const key = await logos.logoKeyOf(legalEntityId);
  if (key === null) {
    return null;
  }
  const bytes = await store.readIfPresent(key);
  if (bytes === null) {
    logger.warn(
      `L'entité « ${legalEntityId} » annonce un logo en base que le stockage n'a pas ` +
        `(clé « ${key} »). Le document sort sans logo ; redéposer la pièce referme l'écart.`,
    );
  }
  return bytes;
}
