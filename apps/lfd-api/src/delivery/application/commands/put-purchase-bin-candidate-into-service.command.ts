import type { BinTypePayload } from "@lfd/backoffice-contracts";

/**
 * « Mettre en service » un format de bac candidat
 * (`plan-bibliotheque-d-achat.md`, B-D2). `payload` est la fiche COMPLÈTE du
 * type de bac réel, pré-remplie depuis le candidat. Rend l'identifiant du type
 * créé. `intentKey` : un double clic ne crée qu'un type.
 */
export class PutPurchaseBinCandidateIntoServiceCommand {
  constructor(
    readonly candidateId: string,
    readonly payload: BinTypePayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}
