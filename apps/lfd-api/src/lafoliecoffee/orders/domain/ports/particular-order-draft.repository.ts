import type { ParticularOrderDraftPayload } from "@lfd/backoffice-contracts";

/** Un brouillon rangé : son contenu, et qui l'a mis de côté quand. */
export interface StoredParticularDraft {
  readonly payload: ParticularOrderDraftPayload;
  readonly savedAt: Date;
  /** La fiche staff, ou `null` si elle a disparu depuis. */
  readonly savedByStaffId: string | null;
}

/** Un brouillon en attente ; `payload` nul : il ne se relit plus. */
export interface PendingParticularDraft {
  readonly buyerUserId: string;
  readonly payload: ParticularOrderDraftPayload | null;
  readonly savedAt: Date;
  readonly savedByStaffId: string | null;
}

/**
 * Le **brouillon de la commande d'un particulier** — un par personne, partagé
 * par l'équipe, comme `OrderDraftRepository` l'est par société. Pas d'agrégat,
 * pour la même raison : une saisie interrompue n'a aucun invariant à protéger.
 */
export abstract class ParticularOrderDraftRepository {
  abstract find(buyerUserId: string): Promise<StoredParticularDraft | null>;

  /** Les brouillons en attente, le plus récent d'abord. */
  abstract pending(): Promise<readonly PendingParticularDraft[]>;

  /** Création ou remplacement : la dernière écriture gagne. */
  abstract save(
    buyerUserId: string,
    payload: ParticularOrderDraftPayload,
    savedByStaffId: string,
  ): Promise<StoredParticularDraft>;

  /** Idempotent : effacer deux fois n'est pas une erreur. */
  abstract discard(buyerUserId: string): Promise<void>;
}
