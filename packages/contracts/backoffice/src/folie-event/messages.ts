/** Écrire aux inscrits d'une soirée (`documentation/folie-event/plan-outils-equipe.md`, § 7). */

/** Un texte dans une langue : l'objet et le corps, sans mise en forme. */
export interface FolieEventMessageText {
  readonly subject: string;
  readonly body: string;
}

/** Ce que l'équipe écrit. L'anglais part à qui a pris son billet en anglais ; `null` : le français pour tous. */
export interface WriteFolieEventMessagePayload {
  readonly sessionId: string;
  readonly fr: FolieEventMessageText;
  readonly en: FolieEventMessageText | null;
}

/** À combien d'adresses un message partirait maintenant. */
export interface FolieEventMessageAudienceView {
  readonly addresses: number;
  /** Parmi elles, celles qui ont pris leur billet en anglais. */
  readonly inEnglish: number;
  /** Combien d'e-mails partent par heure, au plus. */
  readonly perHour: number;
}

export interface FolieEventSentMessageView {
  readonly id: string;
  readonly sessionId: string;
  readonly fr: FolieEventMessageText;
  readonly en: FolieEventMessageText | null;
  readonly sentAt: string;
  /** Le nom de qui l'a envoyé ; `null` : la fiche n'existe plus. */
  readonly sentBy: string | null;
  /** Combien d'adresses ont eu leur e-mail demandé. */
  readonly requested: number;
  /** Tous sont demandés ; `null` : l'envoi continue. */
  readonly finishedAt: string | null;
}
