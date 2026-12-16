import { SetMetadata } from "@nestjs/common";

export const NOT_FOR_AGENT_KEY = "agent-reads:excluded";

/**
 * Retire une lecture de l'annuaire de l'agent : un `GET` qui écrit quelque
 * chose (une trace, un fait) ou qu'il ne doit pas faire pour une autre raison,
 * dite ici.
 *
 * La porte `agent-reads` l'exige sur tout `GET` de l'équipe qui
 * exécute une commande.
 */
export function NotForAgent(reason: string): MethodDecorator {
  return SetMetadata(NOT_FOR_AGENT_KEY, reason);
}
