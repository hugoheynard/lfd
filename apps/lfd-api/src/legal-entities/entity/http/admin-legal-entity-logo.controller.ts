import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { contentDispositionInline } from "@lfd/storage";
import type { Response } from "express";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import {
  RemoveLegalEntityLogoCommand,
  SetLegalEntityLogoCommand,
} from "../application/commands/legal-entity-commands.js";
import type { LegalEntityLogo } from "../application/queries/get-legal-entity-logo.handler.js";
import { GetLegalEntityLogoQuery } from "../application/queries/legal-entity-queries.js";
import {
  EntityLogoNotFoundError,
  InvalidEntityLogoError,
} from "../domain/errors/legal-entity-errors.js";

/**
 * Backstop DoS du multipart, aligné sur le dépôt du KBIS : le domaine tranche
 * bien plus bas (2 Mo), et c'est lui qui porte la règle. Cette borne-ci ne
 * protège que le processus contre un corps qu'on n'a aucune raison de lire.
 */
const LOGO_UPLOAD_HARD_LIMIT = 8 * 1024 * 1024;

/** Le peu qu'on lit du fichier Multer — nom + octets ; le domaine valide le reste. */
interface UploadedFilePart {
  readonly originalname: string;
  readonly buffer: Buffer;
}

/**
 * **Le logo de la société** — le servir, le déposer, le retirer.
 *
 * Même adresse de base et même surface que les autres écrans de l'entité
 * (`b2b_accounting`) : seuls les contrôleurs se répartissent entre la société
 * et l'application (`plan-legal-entities.md`, § 3). La fiche de mandat SEPA,
 * qui dessine ce logo, reste à l'application.
 *
 * 🔴 **Le logo est servi `inline`**, et c'est une frontière de sécurité : un
 * `.svg` ou un `.html` rendu dans notre origine serait un XSS stocké. La garde
 * est le `Content-Type`, relu dans les octets par le domaine.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminLegalEntityLogoController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Sert le **logo courant** de l'entité, pour que l'écran l'affiche.
   *
   * `inline`, et c'est ici que le helper met en garde : « jamais sur du contenu
   * téléversé », parce qu'un `.svg` ou un `.html` rendu dans notre origine est un
   * XSS stocké. La garde n'est pas un jugement sur la provenance, c'est le
   * `Content-Type` : il est **relu dans les octets** par le domaine, et seuls
   * `image/png` et `image/jpeg` peuvent en sortir. Un navigateur ne script ni
   * l'un ni l'autre. Servir en `attachment` ferait télécharger un fichier là où
   * on veut une vignette dans une fiche.
   */
  @Get(":id/logo")
  async logo(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const logo = await this.queries.execute<GetLegalEntityLogoQuery, LegalEntityLogo | null>(
      new GetLegalEntityLogoQuery(id),
    );
    if (logo === null) {
      throw new EntityLogoNotFoundError(id);
    }
    response.setHeader("Content-Type", logo.contentType);
    // Un nom CONSTANT, jamais celui du dépôt : il n'est pas gardé en base, et le
    // faire circuler pour un affichage en vignette n'apporterait qu'une saisie
    // de plus à assainir.
    response.setHeader("Content-Disposition", contentDispositionInline("logo"));
    return new StreamableFile(logo.bytes);
  }

  /**
   * Dépose (ou remplace) le logo. Multipart `file` ; **le domaine valide les
   * octets** — format reconnu à la tête du fichier, taille, côté minimum,
   * quasi-quadrature.
   *
   * Le contrôleur ne revalide rien de tout cela : il constate seulement qu'un
   * fichier est arrivé. Le `mimetype` annoncé par le navigateur n'est même pas
   * lu — il se falsifie d'un champ de formulaire.
   *
   * Une fois par intention (`Idempotency-Key`) : la même clé ne redépose rien.
   */
  @Post(":id/logo")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: LOGO_UPLOAD_HARD_LIMIT } }))
  async setLogo(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @UploadedFile() file: UploadedFilePart | undefined,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    if (file === undefined) {
      throw new InvalidEntityLogoError("aucun fichier reçu. Choisissez une image puis réessayez.");
    }
    await this.commands.execute<SetLegalEntityLogoCommand, void>(
      new SetLegalEntityLogoCommand(id, file.originalname, file.buffer, staffUserId, intentKey),
    );
  }

  /** Retire le logo. Le mandat ressort avec sa cellule vide, et reste valide. */
  @Delete(":id/logo")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "retire un état : rejoué, l'entité n'a déjà plus de logo ; elle est réécrite à l'identique, sans fait ni appel au stockage",
  )
  async removeLogo(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RemoveLegalEntityLogoCommand, void>(
      new RemoveLegalEntityLogoCommand(id),
    );
  }
}
