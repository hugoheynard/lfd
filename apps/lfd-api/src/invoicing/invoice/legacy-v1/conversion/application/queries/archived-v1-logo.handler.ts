import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ArchivedV1Logos } from "../../domain/ports/archived-v1-logos.js";
import {
  ArchivedV1DocumentNotFoundError,
  ArchivedV1LogoUnavailableError,
} from "../../domain/v1-conversion-errors.js";
import { ArchivedV1LogoQuery, type ArchivedV1LogoFile } from "./archived-v1-logo.query.js";

/**
 * **Le logo d'origine**, pour le geste de sortie d'une pièce « logo changé » :
 * le redéposer sur la fiche de la société, relancer l'essai, convertir, puis
 * remettre le logo courant. Un PDF sans logo lisible est un refus qui dit
 * pourquoi et quoi faire.
 */
@QueryHandler(ArchivedV1LogoQuery)
export class ArchivedV1LogoHandler implements IQueryHandler<
  ArchivedV1LogoQuery,
  ArchivedV1LogoFile
> {
  constructor(private readonly logos: ArchivedV1Logos) {}

  /**
   * @throws {ArchivedV1DocumentNotFoundError} pièce inconnue, ou sans document archivé.
   * @throws {ArchivedV1LogoUnavailableError} le PDF ne porte pas de logo lisible.
   */
  async execute(query: ArchivedV1LogoQuery): Promise<ArchivedV1LogoFile> {
    const logo = await this.logos.logoOf(query.invoiceId);
    if (logo === null) {
      throw new ArchivedV1DocumentNotFoundError(query.invoiceId);
    }
    switch (logo.kind) {
      case "file":
        return { extension: logo.extension, bytes: logo.bytes };
      case "none":
        throw new ArchivedV1LogoUnavailableError(
          query.invoiceId,
          "Le document archivé ne porte aucun logo : retirer le logo courant de la société, relancer l'essai, convertir, puis le remettre",
        );
      case "unsupported":
        throw new ArchivedV1LogoUnavailableError(query.invoiceId, logo.reason);
    }
  }
}
