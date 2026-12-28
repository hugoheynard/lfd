/**
 * **À table, vu du client** (`documentation/folie-event/plan-de-table.md`, § 4, § 5
 * et § 10), sans compte : l'acheteur par le lien de ses billets, un convive par le
 * sien. Tout est en `no-store` et ne se lit que dans le navigateur.
 *
 * 🔴 Aucune de ces formes ne rend ce qu'une personne a répondu sur ses allergies,
 * pas même à elle : un lien se transfère. Seulement QUAND elle a répondu.
 */

/**
 * L'en-tête du lien d'un convive, distinct de celui de l'acheteur : l'un n'ouvre
 * pas l'autre. Le mot `token` le fait masquer dans les journaux de l'hébergeur.
 */
export const FOLIE_EVENT_GUEST_HEADER = "x-folie-event-guest-token";

export type FolieEventCelebrationKind = "birthday" | "wedding" | "other";

/** Où en est la demande de rejoindre une tablée. */
export type FolieEventPartyRequestState = "none" | "pending" | "declined";

export interface FolieEventTableGuestView {
  readonly ticketId: string;
  /** `null` : personne n'est nommé. */
  readonly name: string | null;
  /** L'acheteur voit qui a répondu, jamais quoi. */
  readonly answered: boolean;
}

export interface FolieEventCelebrationView {
  readonly kind: FolieEventCelebrationKind;
  readonly note: string;
  readonly ticketId: string | null;
  readonly surprise: boolean;
}

/** Ce que l'acheteur peut faire pour une séance à table. */
export interface FolieEventTableView {
  /** `false` : la date limite est passée ; l'équipe peut encore changer. */
  readonly open: boolean;
  /** ISO. */
  readonly closesAt: string;
  readonly servesMeal: boolean;
  /** Les convives peuvent répondre en ligne : sinon, ne rien dire de leurs réponses. */
  readonly answersOpen: boolean;
  /** `null` : jamais demandé. */
  readonly code: string | null;
  /** Combien ils sont en tout dans la tablée, sans un nom ; `null` : seul. */
  readonly partySize: number | null;
  readonly request: FolieEventPartyRequestState;
  readonly guests: readonly FolieEventTableGuestView[];
  readonly celebration: FolieEventCelebrationView | null;
}

export interface FolieEventPartyCodeView {
  readonly code: string;
}

export interface JoinFolieEventPartyPayload {
  readonly code: string;
}

/** Le code exprime un souhait : l'équipe décide si une tablée est déjà placée. */
export interface FolieEventPartyJoinedView {
  readonly outcome: "joined" | "pending";
  readonly partySize: number | null;
}

export interface NameFolieEventGuestPayload {
  /** `null` retire l'attribution. */
  readonly name: string | null;
  /** `null` : pas d'adresse ; en corrigeant un nom, celle déjà donnée reste. */
  readonly email: string | null;
  /** Une faute corrigée ; sinon une AUTRE personne, même du même nom : la réponse d'avant est effacée. */
  readonly samePerson: boolean;
}

export interface CelebrateFolieEventPayload {
  readonly kind: FolieEventCelebrationKind;
  readonly note: string;
  readonly ticketId: string | null;
  readonly surprise: boolean;
}

/** Le lien d'un convive, à lui envoyer. En refaire un tue le précédent. */
export interface FolieEventGuestLinkView {
  /** À poser dans le fragment de l'adresse, jamais avant. */
  readonly token: string;
}

export interface FolieEventAllergyOptionsView {
  readonly categories: readonly {
    readonly key: string;
    readonly label: string;
    readonly entries: readonly { readonly code: string; readonly label: string }[];
  }[];
  readonly consentText: string;
  readonly consentVersion: string;
}

/**
 * Ce qu'ouvre le lien d'un convive : ni le QR, ni la commande, ni sa tablée, ni
 * une surprise qu'on lui prépare.
 */
export interface FolieEventGuestPageView {
  readonly eventTitle: { readonly fr: string; readonly en?: string | undefined };
  readonly startsAt: string;
  readonly venueName: string | null;
  readonly name: string | null;
  readonly open: boolean;
  readonly closesAt: string;
  /** ISO ; `null` : pas encore répondu. */
  readonly answeredAt: string | null;
  /** `null` : pas de repas, ou les réponses en ligne ne sont pas ouvertes. */
  readonly allergyOptions: FolieEventAllergyOptionsView | null;
}

export interface NameMyselfPayload {
  readonly name: string;
}

export interface AnswerFolieEventAllergiesPayload {
  readonly answer: "none" | "declared";
  readonly choices: readonly { readonly kind: "category" | "entry"; readonly key: string }[];
  readonly note: string;
  /** Jamais coché d'avance. */
  readonly consentGiven: true;
  readonly consentVersion: string;
}
