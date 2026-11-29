import type { AdjustmentProposal } from "../entities/adjustment-proposal.js";

/**
 * **Les propositions de rattrapage, en écriture** — l'agrégat entre et sort
 * entier. Chaque écriture est conditionnée sur l'état lu (`origin`) : un
 * geste concurrent passé entre la lecture et l'écriture fait refuser
 * celle-ci, jamais réécrire un sort.
 */
export abstract class AdjustmentProposalRepository {
  /**
   * Ajoute une proposition neuve, dans l'unité de travail de l'appelant.
   *
   * @throws {ProposalAlreadyPendingError} une proposition vit déjà sur la commande.
   */
  abstract add(proposal: AdjustmentProposal): Promise<void>;

  /** La proposition, sans verrou ; `null` si elle n'existe pas. */
  abstract load(proposalId: string): Promise<AdjustmentProposal | null>;

  /**
   * La proposition, sa ligne verrouillée jusqu'à la fin de l'unité de travail
   * — à appeler dans une. Le verrou de la proposition précède celui des
   * lignes `orders` (`verrous-de-l-annulation.md`).
   */
  abstract lockAndLoad(proposalId: string): Promise<AdjustmentProposal | null>;

  /**
   * Range sa transition, conditionnée sur l'état lu.
   *
   * @throws {ProposalDecidedConcurrentlyError} l'état a changé depuis la lecture.
   */
  abstract save(proposal: AdjustmentProposal): Promise<void>;
}
