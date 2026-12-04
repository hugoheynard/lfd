import type { Buffer } from "node:buffer";

import type { CorrectLegalEntityPayload } from "@lfd/contracts";

/**
 * Les intentions d'écriture sur la société elle-même : identité et siège,
 * mise en service, logo. Groupées dans un fichier, leurs handlers séparés.
 */
export class CorrectLegalEntityCommand {
  constructor(
    readonly legalEntityId: string,
    readonly payload: CorrectLegalEntityPayload,
  ) {}
}

/** Archiver, ou remettre en service. Le drapeau évite deux commandes jumelles. */
export class SetLegalEntityArchivedCommand {
  constructor(
    readonly legalEntityId: string,
    readonly archived: boolean,
  ) {}
}

/**
 * Dépose (ou remplace) le **logo** de l'entité.
 *
 * Les octets traversent la commande, comme pour un KBIS : c'est le domaine qui
 * décide s'ils sont dessinables, pas le contrôleur, et il ne peut le faire qu'en
 * les voyant. Le `fileName` n'est pas rangé — il sert au refus, qui doit nommer
 * le fichier que la personne a sous la main.
 */
export class SetLegalEntityLogoCommand {
  constructor(
    readonly legalEntityId: string,
    readonly fileName: string,
    readonly bytes: Buffer,
    /** La fiche staff de qui dépose — l'acteur de l'intention. */
    readonly staffUserId: string,
    /** La clé d'intention de l'écran : un second envoi ne redépose rien. */
    readonly intentKey: string,
  ) {}
}

/** Retire le logo. Le mandat ressort alors avec sa cellule vide, et c'est valide. */
export class RemoveLegalEntityLogoCommand {
  constructor(readonly legalEntityId: string) {}
}
