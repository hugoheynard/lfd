/**
 * **Ce qui permet à l'auteur de valider sa propre proposition**
 * (`le-pointage-et-les-rattrapages.md`) :
 *
 * - `refused` : rien — l'auteur ne valide pas, une autre personne le fera ;
 * - `granted_right` : il tient le droit propre
 *   (`b2b_accounting_adjustments_self_approval:write`) ;
 * - `four_eyes_off` : la validation à quatre yeux est éteinte, il applique
 *   son geste (décidé par Hugo le 2026-12-14).
 *
 * Il ne joue que pour l'auteur : une autre personne valide quel qu'il soit.
 */
export type SelfApprovalGround = "refused" | "granted_right" | "four_eyes_off";

/** Le motif tracé d'une validation par son auteur. */
export type SelfApprovalReason = Exclude<SelfApprovalGround, "refused">;
