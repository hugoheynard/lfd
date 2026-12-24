import type { FolieEventPublicText } from "./public-event.js";
import type { FolieEventLanguage } from "./tickets.js";

/**
 * L'en-tête du jeton d'une invitation. Le lien le porte dans son fragment
 * (`…/billets/invitation#<jeton>`), que le navigateur n'envoie jamais.
 */
export const FOLIE_EVENT_INVITATION_HEADER = "x-folie-event-invitation-token";

/** Ce qu'un lien d'invitation ouvre (`documentation/folie-event/plan-outils-equipe.md`, § 8). */
export interface FolieEventPublicInvitationView {
  /** `over` : plus de place par ce lien, sans dire pourquoi. */
  readonly state: "open" | "over";
  readonly eventTitle: FolieEventPublicText;
  readonly startsAt: string;
  readonly venueName: string | null;
  readonly ticketTypeName: FolieEventPublicText;
  readonly organizer: string;
  readonly minimumAge: number | null;
  readonly entryConditions: FolieEventPublicText | null;
}

/** Prendre sa place : une par adresse. Le billet arrive par e-mail. */
export interface FolieEventAcceptInvitationPayload {
  readonly name: string;
  readonly email: string;
  readonly language: FolieEventLanguage;
  /** La version des CGU affichée à côté de la case ; absente tant qu'aucune n'est publiée. */
  readonly termsVersionId?: string | null | undefined;
}
