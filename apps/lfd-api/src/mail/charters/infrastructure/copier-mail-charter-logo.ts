import type { ImageShaping } from "@lfd/mail-blocks";
import { Injectable } from "@nestjs/common";

import { MailImageCopier } from "../../images/application/mail-image-copier.service.js";
import { MailCharterLogo } from "../domain/ports/mail-charter-logo.js";

/**
 * La largeur maximale de la copie d'un logo, en pixels. Le rendu l'affiche à
 * 56 px de haut (`layout-header.ts`) : à deux pixels par point, 600 couvre un
 * logo jusqu'à cinq fois plus large que haut.
 */
export const CHARTER_LOGO_COPY_WIDTH_PX = 600;

const LOGO_SHAPING: ImageShaping = { framing: null, maxWidthPx: CHARTER_LOGO_COPY_WIDTH_PX };

/**
 * Le logo d'une charte copié par `MailImageCopier`, le service du même bloc
 * (`mail/images/`) : un adaptateur plutôt qu'une injection directe, pour que
 * la publication s'éprouve sans réseau ni stockage.
 */
@Injectable()
export class CopierMailCharterLogo extends MailCharterLogo {
  constructor(private readonly copier: MailImageCopier) {
    super();
  }

  async copy(sourceUrl: string): Promise<string> {
    return (await this.copier.copy(sourceUrl, LOGO_SHAPING)).url;
  }
}
