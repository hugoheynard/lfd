import { Controller, Get, Param, Query, Res, StreamableFile } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";
import {
  contentDispositionAttachment,
  contentDispositionInline,
  sanitiseFileName,
} from "@lfd/storage";
import type { Response } from "express";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { inlineFilter } from "../../../platform/shared/http/query-filters.js";
import type { SampleMandatePdf } from "../application/queries/export-sample-mandate.handler.js";
import { ExportSampleMandateQuery } from "../application/queries/legal-entity-queries.js";

const fileFilters = z.strictObject({ inline: inlineFilter });

/**
 * **La fiche de mandat SEPA** préremplie de notre bloc créancier, en PDF.
 *
 * Elle dessine le logo et le créancier de la société, et les réglages de
 * mandat de l'application : elle reste à l'application, sous la même adresse
 * que les écrans de la société (`plan-legal-entities.md`, § 3).
 *
 * 🔴 Le partage `inline` / `attachment` est une frontière de sécurité :
 * `inline` n'est légitime que parce que ces octets sont fabriqués ici.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminLegalEntityDocumentsController {
  constructor(private readonly queries: QueryBus) {}

  /**
   * La fiche de mandat SEPA préremplie de notre bloc créancier — un **exemple**,
   * sans débiteur ni RUM.
   *
   * `GET` et non `POST` : rien n'est créé. Deux appels rendent le même fichier au
   * bit près, et aucun mandat n'existe à l'issue. Le jour où un mandat nominatif
   * sera émis, ce sera une commande — frapper une RUM est un fait qu'on garde.
   *
   * Répond **409** si l'entité ne peut pas encaisser, en nommant ce qui manque :
   * c'est `creditorSnapshot()` qui refuse, et il refuse plutôt que de rendre des
   * chaînes vides qu'un gabarit imprimerait sans broncher.
   */
  @Get(":id/mandat-sepa-exemple.pdf")
  async sampleMandate(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
    @Query(new ZodQuery(fileFilters)) filters: z.infer<typeof fileFilters>,
  ): Promise<StreamableFile> {
    const pdf = await this.queries.execute<ExportSampleMandateQuery, SampleMandatePdf>(
      new ExportSampleMandateQuery(id),
    );
    const fileName = sanitiseFileName(pdf.fileName, "mandat-sepa-exemple.pdf");
    response.setHeader("Content-Type", "application/pdf");
    // Deux gestes, une seule route : l'écran veut REGARDER la fiche avant de
    // l'imprimer, et accumuler des PDF dans un dossier de téléchargements pour
    // vérifier une adresse est le contraire d'un contrôle.
    //
    // La bascule attend `1` EXACTEMENT, et le défaut est l'enregistrement. Tester
    // la seule présence du paramètre ferait de `?inline=0` un affichage — un
    // drapeau qui dit oui quand on écrit non est pire que pas de drapeau.
    //
    // 🔴 `inline` n'est légitime que parce que ces octets sont fabriqués ICI :
    // un PDF rendu par un service de domaine, dont nous choisissons le type. Le
    // helper le dit — jamais sur du contenu téléversé, où « inline » rend un
    // `.svg` dans notre origine, c'est-à-dire un XSS stocké.
    response.setHeader(
      "Content-Disposition",
      filters.inline ? contentDispositionInline(fileName) : contentDispositionAttachment(fileName),
    );
    return new StreamableFile(pdf.bytes);
  }
}
