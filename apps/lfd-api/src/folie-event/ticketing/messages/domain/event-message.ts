import { InvalidMessageError } from "./message-errors.js";

export const MAX_SUBJECT = 150;
export const MAX_BODY = 4000;

/** Un objet et un corps, dans une langue. Du texte : aucune mise en forme n'y est lue. */
export interface MessageText {
  readonly subject: string;
  readonly body: string;
}

/** Ce que l'équipe écrit : le français fait foi, l'anglais est entier ou absent. */
export interface MessageTexts {
  readonly fr: MessageText;
  readonly en: MessageText | null;
}

export interface EventMessageSnapshot extends MessageTexts {
  readonly id: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  /** La fiche staff de qui l'a envoyé. */
  readonly sentBy: string;
  readonly sentAt: Date;
  /** Tous les e-mails sont demandés ; `null` : l'envoi continue. */
  readonly finishedAt: Date | null;
}

/**
 * **Un message de l'équipe aux inscrits d'une séance**
 * (`documentation/folie-event/plan-outils-equipe.md`, § 7). Écrit une fois : il
 * dit ce que des gens ont reçu. Seule la fin de son envoi avance.
 */
export class EventMessage {
  private constructor(private state: EventMessageSnapshot) {}

  /** @throws {InvalidMessageError} un objet ou un texte vide, trop long, ou un objet sur plusieurs lignes. */
  static write(input: Omit<EventMessageSnapshot, "finishedAt">): EventMessage {
    return new EventMessage({ ...input, ...checkedMessageTexts(input), finishedAt: null });
  }

  static rehydrate(snapshot: EventMessageSnapshot): EventMessage {
    return new EventMessage(snapshot);
  }

  /** Le texte à envoyer à qui lit cette langue ; le français, faute d'anglais. */
  textFor(language: "fr" | "en"): { readonly language: "fr" | "en" } & MessageText {
    const { fr, en } = this.state;
    return language === "en" && en !== null ? { language: "en", ...en } : { language: "fr", ...fr };
  }

  /** Plus personne à qui écrire. */
  finish(at: Date): void {
    this.state = { ...this.state, finishedAt: this.state.finishedAt ?? at };
  }

  snapshot(): EventMessageSnapshot {
    return this.state;
  }
}

/** @throws {InvalidMessageError} un objet ou un texte vide, trop long, ou un objet sur plusieurs lignes. */
export function checkedMessageTexts({ fr, en }: MessageTexts): MessageTexts {
  return {
    fr: checkedText(fr, "français"),
    en: en === null ? null : checkedText(en, "anglais"),
  };
}

function checkedText({ subject, body }: MessageText, language: string): MessageText {
  const text = { subject: subject.trim(), body: body.trim() };
  if (text.subject === "" || text.subject.length > MAX_SUBJECT || /[\r\n]/u.test(text.subject)) {
    throw new InvalidMessageError(
      `Donnez un objet en ${language}, sur une ligne et en ${String(MAX_SUBJECT)} caractères au plus.`,
    );
  }
  if (text.body === "" || text.body.length > MAX_BODY) {
    throw new InvalidMessageError(
      `Écrivez le message en ${language}, en ${String(MAX_BODY)} caractères au plus.`,
    );
  }
  return text;
}
