/**
 * **Les clés des billets** (`documentation/folie-event/plan-cles-des-billets.md`,
 * § 5). Jamais un secret, un scellé ni une clé publique : l'écran montre de quoi
 * reconnaître une clé, pas de quoi s'en servir.
 */

/** Ce que signe une clé : le QR des billets, ou les liens envoyés par e-mail. */
export type FolieEventTicketingKeyPurpose = "ticket_qr" | "access_link";

/**
 * - `signing` : elle signe en ce moment ;
 * - `waiting` : prête, elle signera à `signsFrom` ;
 * - `recognized` : remplacée, ce qu'elle a signé marche toujours ;
 * - `unreadable` : la clé du coffre ne l'ouvre pas ;
 * - `incoherent` : elle ne correspond pas à sa ligne, elle ne sert plus à rien ;
 * - `withdrawn` : retirée, ce qu'elle a signé ne marche plus.
 */
export type FolieEventTicketingKeyState =
  "signing" | "waiting" | "recognized" | "unreadable" | "incoherent" | "withdrawn";

export interface FolieEventTicketingKeyView {
  readonly id: string;
  readonly state: FolieEventTicketingKeyState;
  /** ISO. */
  readonly signsFrom: string;
  /** ISO. */
  readonly createdAt: string;
  /** Le serveur, ou une personne ; `name` vaut `null` si sa fiche n'existe plus. */
  readonly createdBy:
    { readonly by: "server" } | { readonly by: "staff"; readonly name: string | null };
  readonly withdrawn: { readonly at: string; readonly name: string | null } | null;
}

export interface FolieEventTicketingKeyRingView {
  readonly purpose: FolieEventTicketingKeyPurpose;
  /** `false` : rien ne peut signer, la billetterie est arrêtée jusqu'à « Créer une clé neuve ». */
  readonly canSign: boolean;
  /** La plus récente d'abord. */
  readonly keys: readonly FolieEventTicketingKeyView[];
}

/** Les deux usages, toujours présents : le QR, puis les liens. */
export interface FolieEventTicketingKeysView {
  readonly rings: readonly FolieEventTicketingKeyRingView[];
}
