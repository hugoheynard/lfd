import type { StaffPermission } from "./staff-access.js";

/**
 * Une lecture que l'agent peut faire : `GET` sur `path`, sans rien écrire
 * (`documentation/ops/lecture-par-l-agent.md`).
 */
export interface AgentReadView {
  /** Le gabarit, paramètres compris : `/admin/orders/:id`. */
  readonly path: string;
  /** Ce qui répond : `AdminOrdersController.detail`. */
  readonly handler: string;
  /** Ce que la lecture rend, en une phrase (`@AgentRead`) ; la porte `agent-reads` l'exige. */
  readonly description: string;
  /** L'une suffit ; vide quand toute personne de l'équipe peut lire. */
  readonly permissions: readonly StaffPermission[];
  /** Le schéma JSON des filtres que la route applique ; `null` si elle n'en a pas. */
  readonly filters: Readonly<Record<string, unknown>> | null;
}

/** `GET admin/agent-reads` — les lectures permises à qui demande. */
export interface AgentReadsView {
  readonly reads: readonly AgentReadView[];
}

/**
 * La réponse d'une lecture de l'annuaire. Sa forme dépend de la route : l'agent
 * la reçoit en texte, aucun code ne s'appuie dessus.
 */
export type AgentReadAnswer = unknown;
