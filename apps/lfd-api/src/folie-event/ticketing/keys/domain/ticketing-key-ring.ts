import {
  TicketingKeyAlreadyWaitingError,
  TicketingKeyAlreadyWithdrawnError,
  TicketingKeyNotFoundError,
} from "./key-errors.js";
import type { TicketingKeyMaker } from "./ports/ticketing-key-maker.js";
import type { MadeTicketingKey, TicketingKey, TicketingKeyPurpose } from "./ticketing-key.js";

/**
 * L'attente d'une clé de QR neuve : un téléphone de la porte garde les clés
 * avec sa liste, et une clé qui servirait aussitôt lui serait inconnue hors
 * réseau (tranché par Hugo le 2026-12-27). Les liens n'attendent pas.
 */
const QR_KEY_DELAY_MS = 48 * 60 * 60 * 1000;

/** Qui fait le geste, et quand. */
export interface TicketingKeyGesture {
  readonly at: Date;
  readonly by: string;
}

/** Une clé à insérer : celle de l'anneau, et ce que la fabrique en a rendu. */
export interface TicketingKeyToInsert {
  readonly key: TicketingKey;
  readonly made: MadeTicketingKey;
}

/**
 * **Les clés d'un usage** (`plan-cles-des-billets.md`, § 2) : laquelle signe,
 * lesquelles vérifient, et ce qu'un geste a le droit d'y changer.
 *
 * Aucun état « courante » n'est écrit : la clé qui signe se déduit de l'heure,
 * donc rien ne bascule, et rien ne s'oublie.
 */
export class TicketingKeyRing {
  private readonly added: TicketingKeyToInsert[] = [];
  private readonly withdrawn: TicketingKey[] = [];

  private constructor(
    readonly purpose: TicketingKeyPurpose,
    private keys: readonly TicketingKey[],
  ) {}

  static rehydrate(purpose: TicketingKeyPurpose, keys: readonly TicketingKey[]): TicketingKeyRing {
    return new TicketingKeyRing(purpose, [...keys]);
  }

  /** Aucune ligne, retirée ou illisible comprises : seul cas où le serveur crée une clé de lui-même. */
  get isEmpty(): boolean {
    return this.keys.length === 0;
  }

  snapshot(): readonly TicketingKey[] {
    return [...this.keys];
  }

  /** Ce que `save` insère. */
  toInsert(): readonly TicketingKeyToInsert[] {
    return [...this.added];
  }

  /** Ce que `save` marque retiré. */
  toWithdraw(): readonly TicketingKey[] {
    return [...this.withdrawn];
  }

  /**
   * La clé qui signe : la dernière entrée en service ; à défaut, la plus
   * ancienne qui attend. Ce repli sert une requête dont l'heure, gelée à son
   * arrivée, précède la création de la clé, et une clé en service retirée ou
   * illisible pendant qu'une autre attend.
   */
  signingKey(at: Date): TicketingKey | null {
    const usable = this.keys.filter(isUsable).sort(byStart);
    const started = usable.filter(({ signsFrom }) => signsFrom <= at);
    return started.at(-1) ?? usable[0] ?? null;
  }

  /** Celles qui ouvrent un lien : leur secret est nécessaire. */
  openingKeys(): readonly TicketingKey[] {
    return this.keys.filter(isUsable);
  }

  /** Celles qui vérifient un QR, donc que la porte reçoit : illisible, la partie publique suffit. */
  verifyingKeys(): readonly TicketingKey[] {
    return this.depositKeys().filter(({ withdrawal }) => withdrawal === null);
  }

  /** Celles qui vérifient un QR déposé par la porte : les retirées en plus, la personne est entrée. */
  depositKeys(): readonly TicketingKey[] {
    return this.keys.filter(({ condition }) => condition !== "incoherent");
  }

  /**
   * La première clé, créée par le serveur, en service aussitôt. S'il existe une
   * ligne, même illisible, rien ne se crée : une clé du coffre fausse le temps
   * d'un déploiement ne laisse ni clé parasite ni lien mort.
   *
   * @returns `false` si l'anneau n'est pas vide.
   */
  createFirst(maker: TicketingKeyMaker, at: Date): boolean {
    if (!this.isEmpty) {
      return false;
    }
    this.add(maker, { signsFrom: at, at, by: null });
    return true;
  }

  /**
   * Change la clé : la neuve attend pour le QR, sert aussitôt pour les liens ou
   * si aucune n'est lisible. L'ancienne vérifie toujours.
   *
   * @throws {TicketingKeyAlreadyWaitingError} une clé neuve attend déjà son heure.
   */
  rotate(maker: TicketingKeyMaker, { at, by }: TicketingKeyGesture): void {
    const usable = this.openingKeys();
    const waiting = usable.find(({ signsFrom }) => signsFrom > at);
    if (waiting !== undefined) {
      throw new TicketingKeyAlreadyWaitingError(waiting.signsFrom);
    }
    const waits = this.purpose === "ticket_qr" && usable.length > 0;
    const signsFrom = waits ? new Date(at.getTime() + QR_KEY_DELAY_MS) : at;
    this.add(maker, { signsFrom, at, by });
  }

  /**
   * Retire une clé. S'il n'en reste aucune lisible, une neuve signe aussitôt.
   *
   * @throws {TicketingKeyNotFoundError} aucune clé de cet usage sous cet identifiant.
   * @throws {TicketingKeyAlreadyWithdrawnError} une clé retirée ne se retire pas deux fois.
   */
  withdraw(id: string, maker: TicketingKeyMaker, { at, by }: TicketingKeyGesture): void {
    const key = this.keys.find((one) => one.id === id);
    if (key === undefined) {
      throw new TicketingKeyNotFoundError(id);
    }
    if (key.withdrawal !== null) {
      throw new TicketingKeyAlreadyWithdrawnError();
    }
    const gone: TicketingKey = { ...key, withdrawal: { at, by } };
    this.keys = this.keys.map((one) => (one.id === id ? gone : one));
    this.withdrawn.push(gone);
    if (this.openingKeys().length === 0) {
      this.add(maker, { signsFrom: at, at, by });
    }
  }

  private add(
    maker: TicketingKeyMaker,
    {
      signsFrom,
      at,
      by,
    }: { readonly signsFrom: Date; readonly at: Date; readonly by: string | null },
  ): void {
    const made = maker.make(this.purpose);
    const key: TicketingKey = {
      id: made.id,
      condition: "readable",
      signsFrom,
      createdAt: at,
      createdBy: by,
      withdrawal: null,
    };
    this.keys = [...this.keys, key];
    this.added.push({ key, made });
  }
}

/** Ni retirée, et son secret s'ouvre. */
function isUsable({ withdrawal, condition }: TicketingKey): boolean {
  return withdrawal === null && condition === "readable";
}

/** Par entrée en service ; à égalité, par identifiant, lui-même trié par le temps. */
function byStart(a: TicketingKey, b: TicketingKey): number {
  return a.signsFrom.getTime() - b.signsFrom.getTime() || (a.id < b.id ? -1 : 1);
}
