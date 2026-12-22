import type { VehiclePayload } from "@lfd/backoffice-contracts";

/**
 * « Ajouter à la flotte » un véhicule candidat
 * (`plan-bibliotheque-d-achat.md`, B-D2). `payload` est la fiche COMPLÈTE du
 * véhicule réel — l'écran la pré-remplit depuis le candidat, on la complète
 * (plaque, énergie…). Rend l'identifiant du véhicule créé. `intentKey` : un
 * double clic n'ajoute qu'un véhicule.
 */
export class AddPurchaseVehicleCandidateToFleetCommand {
  constructor(
    readonly candidateId: string,
    readonly payload: VehiclePayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}
