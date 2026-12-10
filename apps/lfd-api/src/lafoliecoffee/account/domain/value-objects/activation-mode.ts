/**
 * **La forme d'une activation commerciale.**
 *
 * - `manual` : un membre de l'équipe a cliqué « Activer », après la porte
 *   d'activation ;
 * - `carried` : un site qui suit la facturation de son principal actif, et
 *   joignable, s'est activé au geste de l'équipe qui a rendu ces conditions
 *   vraies (création, suivi, activation du principal, numéro saisi). Il n'a
 *   rien d'autre à fournir : son identité est celle du principal.
 *
 * Une activation antérieure à la colonne n'a pas de forme écrite : elle se lit
 * `manual`, la seule qui existait.
 */
export const ACTIVATION_MODES = ["manual", "carried"] as const;

export type ActivationMode = (typeof ACTIVATION_MODES)[number];

/** Une valeur lue en base, ou `null` (activation antérieure à la colonne). */
export function activationModeOf(value: string | null): ActivationMode | null {
  return ACTIVATION_MODES.find((mode) => mode === value) ?? null;
}
