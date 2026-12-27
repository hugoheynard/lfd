import type { KeyObject } from "node:crypto";

import { Injectable, Logger } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { FirstTicketingKeys } from "../application/first-ticketing-keys.js";
import { TicketingKeysMissingError } from "../domain/key-errors.js";
import type { IssuingKeys } from "../domain/ports/issuing-keys.js";
import type { TicketingKeysUpkeep } from "../domain/ports/ticketing-keys-upkeep.js";
import type { TicketingKeyRing } from "../domain/ticketing-key-ring.js";
import { keyMark } from "../domain/ticketing-key.js";
import type { AccessLinkKeys, TicketQrKeys } from "./key-material.js";
import type { OpenedTicketingKeys } from "./sealed-ticketing-key.js";
import { TicketingKeySource } from "./ticketing-key-source.js";

/** Un faux QR ne doit pas coûter une lecture à chaque passage. */
const UNKNOWN_KID_REREAD_MS = 10_000;

/**
 * **Le trousseau** (`plan-cles-des-billets.md`, § 4) : les clés ouvertes, en
 * mémoire. Un seul par processus, tenu par `TicketingKeysModule` : deux
 * exemplaires, et l'un signerait encore sous une clé que l'autre sait retirée.
 */
@Injectable()
export class TicketingKeyring
  implements TicketQrKeys, AccessLinkKeys, IssuingKeys, TicketingKeysUpkeep
{
  private readonly logger = new Logger("TicketingKeyring");
  private opened: OpenedTicketingKeys | null = null;
  private loadedAt: Date | null = null;
  /** L'ordre de départ des lectures : une lecture partie plus tôt n'écrase pas une plus récente. */
  private started = 0;
  private applied = 0;
  private pending: Promise<void> | null = null;
  private lastFaults = "";

  constructor(
    private readonly source: TicketingKeySource,
    private readonly first: FirstTicketingKeys,
    private readonly clock: Clock,
  ) {}

  signingQrKey(): { readonly kid: string; readonly privateKey: KeyObject } {
    const kid = this.signingKid(this.opened?.ticketQr.ring);
    const privateKey = this.opened?.ticketQr.privateKeys.get(kid);
    return { kid, privateKey: present(privateKey) };
  }

  verifyingQrKeys(): ReadonlyMap<string, KeyObject> {
    const { ring, publicKeys } = present(this.opened).ticketQr;
    return someOf(ring.verifyingKeys(), publicKeys);
  }

  withdrawnQrKids(): readonly string[] {
    return present(this.opened)
      .ticketQr.ring.withdrawnKeys()
      .map(({ id }) => id);
  }

  async depositQrKeys(kids: readonly string[]): Promise<ReadonlyMap<string, KeyObject>> {
    if (kids.some((kid) => this.opened?.ticketQr.publicKeys.has(kid) === false)) {
      await this.rereadForUnknownKid();
    }
    const { ring, publicKeys } = present(this.opened).ticketQr;
    return someOf(ring.depositKeys(), publicKeys);
  }

  signingLinkKey(): Buffer {
    const kid = this.signingKid(this.opened?.accessLink.ring);
    return present(this.opened?.accessLink.secrets.get(kid));
  }

  openingLinkKeys(): readonly Buffer[] {
    const { ring, secrets } = present(this.opened).accessLink;
    return [...someOf(ring.openingKeys(), secrets).values()];
  }

  async retryIfMissing(): Promise<void> {
    if (this.canSign()) {
      return;
    }
    try {
      await this.shared(() => this.refresh());
    } catch (error: unknown) {
      this.logger.error("Les clés de la billetterie n'ont pas pu être relues.", error);
    }
  }

  async refresh(): Promise<void> {
    const opened = await this.read();
    const never = [opened.ticketQr.ring, opened.accessLink.ring].filter(({ isEmpty }) => isEmpty);
    if (never.length > 0) {
      await this.first.createFor(never.map(({ purpose }) => purpose));
      await this.read();
    }
  }

  /** Dans la transaction du paiement : la lecture la rejoint, et n'est partagée avec personne. */
  async assertReady(): Promise<void> {
    if (!this.canSign()) {
      await this.read();
    }
    if (!this.canSign()) {
      throw new TicketingKeysMissingError();
    }
  }

  private async rereadForUnknownKid(): Promise<void> {
    const elapsed = this.clock.now().getTime() - (this.loadedAt?.getTime() ?? 0);
    if (elapsed >= UNKNOWN_KID_REREAD_MS || this.pending !== null) {
      await this.shared(async () => {
        await this.read();
      });
    }
  }

  /** Plusieurs requêtes qui attendent la même lecture n'en font qu'une. */
  private shared(load: () => Promise<void>): Promise<void> {
    this.pending ??= load().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  /** Lit et garde. Échouée, la mémoire garde ce qu'elle avait. */
  private async read(): Promise<OpenedTicketingKeys> {
    this.started += 1;
    const turn = this.started;
    const at = this.clock.now();
    const opened = await this.source.readAll();
    if (turn > this.applied) {
      this.applied = turn;
      this.opened = opened;
      this.loadedAt = at;
      this.reportFaults(opened);
    }
    return opened;
  }

  private canSign(): boolean {
    const at = this.clock.now();
    return (
      this.opened !== null &&
      this.opened.ticketQr.ring.signingKey(at) !== null &&
      this.opened.accessLink.ring.signingKey(at) !== null
    );
  }

  private signingKid(ring: TicketingKeyRing | undefined): string {
    return present(ring?.signingKey(this.clock.now())).id;
  }

  /** Dit une fois ce qui ne s'ouvre pas, et de nouveau si cela change : jamais une valeur. */
  private reportFaults({ ticketQr, accessLink }: OpenedTicketingKeys): void {
    const lines = [ticketQr.ring, accessLink.ring].flatMap((ring) => faultsOf(ring));
    const faults = lines.join(" ");
    if (faults !== "" && faults !== this.lastFaults) {
      this.logger.error(`Clés de la billetterie : ${faults}`);
    }
    this.lastFaults = faults;
  }
}

function faultsOf(ring: TicketingKeyRing): readonly string[] {
  const kept = ring.snapshot().filter(({ withdrawal }) => withdrawal === null);
  const damaged = kept
    .filter(({ condition }) => condition !== "readable")
    .map(({ id, condition }) =>
      condition === "unreadable"
        ? `${ring.purpose} ${keyMark(id)}… ne s'ouvre pas (FIELD_ENCRYPTION_KEY a-t-elle changé ?).`
        : `${ring.purpose} ${keyMark(id)}… ne correspond pas à sa ligne : elle ne sert plus.`,
    );
  return ring.isEmpty || ring.openingKeys().length > 0
    ? damaged
    : [...damaged, `${ring.purpose} : aucune clé ne peut signer, et aucune ne se crée seule.`];
}

/** @throws {TicketingKeysMissingError} rien n'est chargé, ou rien ne peut signer. */
function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new TicketingKeysMissingError();
  }
  return value;
}

/** Le matériel de ces clés ; aucune, c'est une panne, pas une réponse vide. */
function someOf<T>(
  keys: readonly { readonly id: string }[],
  material: ReadonlyMap<string, T>,
): ReadonlyMap<string, T> {
  const found = new Map<string, T>();
  for (const { id } of keys) {
    const one = material.get(id);
    if (one !== undefined) found.set(id, one);
  }
  if (found.size === 0) {
    throw new TicketingKeysMissingError();
  }
  return found;
}
