import type { Buffer } from "node:buffer";

import { Logger } from "@nestjs/common";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DocumentStore } from "../../../../platform/storage/document-store.js";
import { EntityLogo } from "../../../channels/readings/entity-logo.js";
import { EntityLogoUnreadableError } from "../../domain/errors/legal-entity-errors.js";
import { entityLogoContentType } from "../../domain/value-objects/entity-logo.js";
import { GetLegalEntityLogoQuery } from "./legal-entity-queries.js";

/** Les octets du logo et ce qu'ils sont, prêts à partir sur le fil. */
export interface LegalEntityLogo {
  readonly bytes: Buffer;
  readonly contentType: string;
}

/**
 * Sert le logo courant d'une entité, ou `null`.
 *
 * ## `readIfPresent`, et pas `read`
 *
 * Une entité sans logo est le cas COURANT, pas une anomalie : `read` traite
 * l'absence en panne — c'est son contrat — et ferait donc crier le journal sur
 * un chemin parfaitement sain. Pire, l'envelopper d'un `try/catch` qui rend
 * `null` avalerait les vraies pannes : un bucket mal nommé deviendrait « pas de
 * logo », et le symptôme d'un stockage cassé serait l'absence de symptôme.
 *
 * Ici l'absence est une RÉPONSE, et une panne reste une panne qui lève.
 *
 * ## Le type est relu dans les octets
 *
 * Aucune colonne ne le porte : la base ne garde que la clé. Le relire coûte huit
 * comparaisons et évite une colonne qui pourrait mentir sur ce qu'on sert — ce
 * qui, sur du contenu déposé, est la moitié d'un XSS stocké.
 */
@QueryHandler(GetLegalEntityLogoQuery)
export class GetLegalEntityLogoHandler implements IQueryHandler<
  GetLegalEntityLogoQuery,
  LegalEntityLogo | null
> {
  private readonly logger = new Logger("EntityLogo");

  constructor(
    private readonly logos: EntityLogo,
    private readonly store: DocumentStore,
  ) {}

  async execute(query: GetLegalEntityLogoQuery): Promise<LegalEntityLogo | null> {
    // L'absence — entité inconnue, pas de clé, ou une clé que le bucket ne
    // sert pas — se rend comme une absence plutôt que comme une panne : le
    // geste de sortie est le même (redéposer).
    const key = await this.logos.logoKeyOf(query.legalEntityId);
    if (key === null) {
      return null;
    }
    const bytes = await this.store.readIfPresent(key);
    if (bytes === null) {
      // La base n'écrit la clé qu'APRÈS le rangement, et le retrait efface la
      // clé sans toucher au bucket : « clé en base, rien derrière » veut dire
      // qu'on regarde un autre stockage, ou qu'un objet a été retiré à la main.
      this.logger.warn(
        `L'entité « ${query.legalEntityId} » annonce un logo en base que le stockage n'a pas ` +
          `(clé « ${key} »). Le document sort sans logo ; redéposer la pièce referme l'écart.`,
      );
      return null;
    }
    const contentType = entityLogoContentType(bytes);
    if (contentType === null) {
      throw new EntityLogoUnreadableError(query.legalEntityId);
    }
    return { bytes, contentType };
  }
}
