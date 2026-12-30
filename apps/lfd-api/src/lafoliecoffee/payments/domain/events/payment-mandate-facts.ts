import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les **faits du mandat de prélèvement** — ce que le journal retient d'une
 * autorisation de débit.
 *
 * Tous partent par `publishTraced`, dans la transaction de l'écriture qu'ils
 * décrivent, **client comme staff** (`documentation/comptabilite/mandat/le-mandat-cote-client.md`
 * §7 #7 et §9 #3). La raison est celle d'`ACCOUNTING_FACTS` : chacun de ces
 * gestes finit opposé en contestation, et « qui a frappé cette RUM, qui a
 * déposé ce scan, qui l'a activé » doit avoir une réponse.
 *
 * Un fait par geste, et `via` dit qui l'a fait — plutôt qu'un type par canal :
 * le lecteur cherche « les frappes de cette société », pas « les frappes
 * client » d'un côté et « staff » de l'autre.
 *
 * ⚠️ Aucun payload ne porte d'IBAN, ni même `last4` : le journal se relit des
 * années après, et une coordonnée bancaire n'a rien à y faire.
 */
export const PAYMENT_MANDATE_FACTS = {
  /** Une RUM est frappée : un papier à signer existe. */
  minted: "payment_mandate.minted",
  /** Un scan signé est déposé sur le brouillon — ou remplace le précédent. */
  proofAttached: "payment_mandate.proof_attached",
  /**
   * L'équipe a remplacé le scan d'un mandat ACTIF, activé sur le mauvais papier,
   * et au besoin sa date de signature. La référence ne bouge pas.
   */
  proofCorrected: "payment_mandate.proof_corrected",
  /** Le staff déclare le papier signé : le mandat autorise désormais un débit. */
  signed: "payment_mandate.signed",
  /**
   * Le staff révoque le mandat courant — actif ou brouillon — depuis la fiche
   * (depuis le 2026-09-19, `documentation/journalisation/architecture-journalisation.md`
   * lot 1) : c'est le geste qui arrête les prélèvements, et il n'avait aucune
   * trace hors de la colonne `revoked_at`.
   */
  revoked: "payment_mandate.revoked",
  /**
   * Le staff a envoyé le mandat frappé au client, par courriel (décidé par
   * Hugo le 2026-09-19 : « je dois savoir mandat envoyé par mail »).
   *
   * 🔴 Écrit **après** l'envoi, hors transaction : un courriel parti ne se
   * rattrape pas, et un fait écrit avant dirait envoyé un papier que le
   * fournisseur a refusé. La charge porte l'identifiant du fournisseur
   * (`null` en mode à blanc), **jamais l'adresse** : le journal se relit des
   * années après, et l'identifiant suffit à retrouver l'envoi chez Resend.
   */
  sent: "payment_mandate.sent",
  /** Le brouillon est révoqué parce que ce qu'il imprime a changé. */
  draftVoided: "payment_mandate.draft_voided",
  /**
   * Les zones 14 et 19 sont réécrites — **avec ou sans brouillon** (décidé le
   * 2026-09-14, plan §10). Sans ce fait, une référence changée sur les relevés
   * du client n'aurait ni auteur ni date.
   */
  optionsChanged: "payment_mandate.options_changed",
  /**
   * Le scan d'un mandat **jamais signé** est détruit du stockage — remplacé sur
   * le brouillon, ou brouillon devenu caduc (plan
   * `documentation/comptabilite/mandat/restes-du-mandat.md`).
   *
   * 🔴 Écrit **seulement après une suppression réussie**, et hors transaction :
   * la suppression ne se restaure pas, elle part donc après la validation. Un
   * fait écrit avant, ou malgré un échec, dirait détruite une pièce toujours
   * dans le bucket (plan §7 #11). Aucune clé de stockage au payload.
   */
  proofPurged: "payment_mandate.proof_purged",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/**
 * Pourquoi un scan a été détruit : remplacé par un autre sur le même brouillon,
 * ou porté par un brouillon devenu caduc.
 */
export type ProofPurgeCause = "proof_replaced" | "draft_voided";

/** Qui a fait le geste : un agent du back-office, ou le client depuis « Mon compte ». */
export type MandateActorChannel = "staff" | "customer";

/**
 * Ce qui a changé sur le papier et rendu le brouillon caduc.
 *
 * Les deux dernières viennent d'un réglage de l'**entité émettrice** (plan
 * `documentation/comptabilite/mandat/mandat-deux-schemas.md`) : elles révoquent tous
 * ses brouillons d'un coup, et non celui d'une société.
 */
export type DraftVoidingCause =
  | "bank_account_changed"
  | "mandate_options_changed"
  | "mandate_scheme_changed"
  | "mandate_defaults_changed";
