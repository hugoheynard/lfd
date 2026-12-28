import {
  EventContactForInternalError,
  EventInternalWithContactError,
  EventQuoteForContactError,
} from "../errors/event-contact-errors.js";
import { EventQuoteLinkedError } from "../errors/event-purpose-errors.js";
import type { EventContact } from "../value-objects/event-contact.js";
import type { EventOrderTerms } from "../value-objects/event-order-terms.js";
import type {
  EventKind,
  EventPurpose,
  EventQuoteStanding,
} from "../value-objects/event-purpose.js";
import type { EventContactRecord, EventOrderTermsRecord } from "./event-state.js";

/**
 * **Pour qui est l'événement** : son type, son devis, et son client — enregistré
 * avec un règlement (`terms`), ou sans compte (`contact`). **L'un ou l'autre** :
 * poser l'un retire l'autre.
 *
 * Les deux peuvent se relire ensemble : une version antérieure de l'API pose des
 * termes sans connaître le contact. Rien n'est alors choisi à la place de
 * l'équipe, le prochain geste tranche.
 *
 * Il retient ce qu'un geste a changé, seul à s'écrire.
 */
export class EventCustomerFile {
  private purposeChanged = false;
  private termsChanged = false;
  private contactChanged = false;

  constructor(
    private currentPurpose: EventPurpose,
    private currentTerms: EventOrderTermsRecord | null,
    private currentContact: EventContactRecord | null,
  ) {}

  get purpose(): EventPurpose {
    return this.currentPurpose;
  }

  get terms(): EventOrderTermsRecord | null {
    return this.currentTerms;
  }

  get contact(): EventContactRecord | null {
    return this.currentContact;
  }

  get isPurposeChanged(): boolean {
    return this.purposeChanged;
  }

  /** Les termes ont été posés ou retirés depuis le chargement. */
  get isTermsChanged(): boolean {
    return this.termsChanged;
  }

  /** Le contact a été posé ou retiré depuis le chargement. */
  get isContactChanged(): boolean {
    return this.contactChanged;
  }

  /** L'événement sait pour qui il est : ses commandes peuvent s'ajouter. */
  get isKnown(): boolean {
    return this.currentTerms !== null || this.currentContact !== null;
  }

  /**
   * @throws {EventInternalWithContactError} un client sans compte n'est pas une maison.
   * @throws {EventQuoteLinkedError} un devis est rattaché, et il deviendrait interne.
   */
  setKind(kind: EventKind): void {
    if (kind === "internal" && this.currentContact !== null) {
      throw new EventInternalWithContactError();
    }
    this.changePurpose(this.currentPurpose.withKind(kind));
  }

  /**
   * Les autres refus sont ceux de {@link EventPurpose.withQuote}.
   *
   * @throws {EventQuoteForContactError} le client est sans compte.
   */
  linkQuote(quote: EventQuoteStanding): void {
    if (this.currentContact !== null) {
      throw new EventQuoteForContactError();
    }
    this.changePurpose(this.currentPurpose.withQuote(quote, this.currentTerms?.terms ?? null));
  }

  unlinkQuote(): void {
    this.changePurpose(this.currentPurpose.withoutQuote());
  }

  /** Pose le client enregistré et retire le contact. Refus : {@link EventPurpose.assertAccepts}. */
  setTerms(terms: EventOrderTerms, by: string, at: Date): void {
    this.currentPurpose.assertAccepts(terms, this.currentTerms?.terms ?? null);
    this.currentTerms = { terms, updatedBy: by, updatedAt: at };
    this.termsChanged = true;
    this.removeContact();
  }

  /**
   * Pose le client sans compte et retire les termes.
   *
   * @throws {EventContactForInternalError} l'événement est interne.
   * @throws {EventQuoteLinkedError} un devis est rattaché, au nom d'un client enregistré.
   */
  setContact(contact: EventContact, by: string, at: Date): void {
    if (this.currentPurpose.kind === "internal") {
      throw new EventContactForInternalError();
    }
    if (this.currentPurpose.quoteId !== null) {
      throw new EventQuoteLinkedError("noter un client sans compte");
    }
    this.currentContact = { contact, updatedBy: by, updatedAt: at };
    this.contactChanged = true;
    if (this.currentTerms !== null) {
      this.currentTerms = null;
      this.termsChanged = true;
    }
  }

  /** Rend `false` quand il n'y avait rien à retirer. */
  removeContact(): boolean {
    if (this.currentContact === null) {
      return false;
    }
    this.currentContact = null;
    this.contactChanged = true;
    return true;
  }

  private changePurpose(next: EventPurpose): void {
    this.currentPurpose = next;
    this.purposeChanged = true;
  }
}
