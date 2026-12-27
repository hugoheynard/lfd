import { randomBytes } from "node:crypto";

import { AesGcmFieldCipher } from "../../../../../platform/crypto/aes-gcm-field-cipher.js";
import { FieldCipher } from "../../../../../platform/crypto/field-cipher.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { FirstTicketingKeys } from "../../application/first-ticketing-keys.js";
import { TicketingKeyRingRepository } from "../../domain/ports/ticketing-key-ring.repository.js";
import type { TicketingKeyRing } from "../../domain/ticketing-key-ring.js";
import type { TicketingKeyPurpose } from "../../domain/ticketing-key.js";
import { CryptoTicketingKeyMaker } from "../crypto-ticketing-key-maker.js";
import { Ed25519DepositedTickets } from "../ed25519-deposited-tickets.js";
import { Ed25519TicketSigner } from "../ed25519-ticket-signer.js";
import { Ed25519VerificationKeys } from "../ed25519-verification-keys.js";
import { HmacAccessTokens } from "../hmac-access-tokens.js";
import { HmacGuestLinkTokens } from "../hmac-guest-link-tokens.js";
import {
  openKeys,
  type OpenedTicketingKeys,
  type TicketingKeyRow,
} from "../sealed-ticketing-key.js";
import { TicketingKeySource } from "../ticketing-key-source.js";
import { TicketingKeyring } from "../ticketing-keyring.js";

export const HOUR_MS = 60 * 60 * 1000;

/** Le vrai coffre, dont on change la clé en cours de test. */
class Vault extends FieldCipher {
  private readonly original = new AesGcmFieldCipher(randomBytes(32));
  private current = this.original;
  replaceKey(): void {
    this.current = new AesGcmFieldCipher(randomBytes(32));
  }
  restoreKey(): void {
    this.current = this.original;
  }
  seal(plaintext: string): string {
    return this.current.seal(plaintext);
  }
  open(sealed: string): string {
    return this.current.open(sealed);
  }
  sealBytes(plaintext: Buffer): Buffer {
    return this.current.sealBytes(plaintext);
  }
  openBytes(sealed: Buffer): Buffer {
    return this.current.openBytes(sealed);
  }
}

/** La table en mémoire : ce que Prisma range et relit. */
export class KeyTable extends TicketingKeyRingRepository {
  rows: TicketingKeyRow[] = [];

  constructor(private readonly vault: FieldCipher) {
    super();
  }

  loadForUpdate(purpose: TicketingKeyPurpose): Promise<TicketingKeyRing> {
    const opened = openKeys(
      this.vault,
      this.rows.filter((row) => row.purpose === purpose),
    );
    return Promise.resolve(purpose === "ticket_qr" ? opened.ticketQr.ring : opened.accessLink.ring);
  }

  loadHoldingForUpdate(keyId: string): Promise<TicketingKeyRing | null> {
    const row = this.rows.find(({ id }) => id === keyId);
    return row === undefined ? Promise.resolve(null) : this.loadForUpdate(row.purpose);
  }

  save(ring: TicketingKeyRing): Promise<void> {
    const added = ring.toInsert().map(({ key, made }) => ({
      ...key,
      ...made,
      purpose: ring.purpose,
      withdrawnAt: null,
      withdrawnBy: null,
    }));
    const gone = new Map(ring.toWithdraw().map(({ id, withdrawal }) => [id, withdrawal]));
    this.rows = [...this.rows, ...added].map((row) => {
      const withdrawal = gone.get(row.id);
      return withdrawal === undefined || withdrawal === null
        ? row
        : { ...row, withdrawnAt: withdrawal.at, withdrawnBy: withdrawal.by };
    });
    return Promise.resolve();
  }
}

/** La lecture du trousseau : comptée, et qu'on peut mettre en panne ou retenir. */
export class CountedSource extends TicketingKeySource {
  reads = 0;
  down = false;
  held: Promise<void> | null = null;

  constructor(
    private readonly vault: FieldCipher,
    private readonly table: KeyTable,
  ) {
    super();
  }

  async readAll(): Promise<OpenedTicketingKeys> {
    this.reads += 1;
    const { rows } = this.table;
    if (this.held !== null) await this.held;
    if (this.down) throw new Error("la base ne répond pas");
    return openKeys(this.vault, rows);
  }
}

/** Le vrai trousseau et ses vrais adaptateurs, sur une table et une horloge à la main. */
export function keyScene() {
  const clock = new FixedClock(new Date());
  const vault = new Vault();
  const table = new KeyTable(vault);
  const source = new CountedSource(vault, table);
  const maker = new CryptoTicketingKeyMaker(vault, new FixedIdGenerator("k"));
  const first = new FirstTicketingKeys(table, maker, new DirectUnitOfWork(), clock);
  const keyring = new TicketingKeyring(source, first, clock);

  /** Un geste sur l'anneau, rangé puis relu, comme le fera l'écran de l'équipe. */
  async function change(purpose: TicketingKeyPurpose, act: (ring: TicketingKeyRing) => void) {
    const ring = await table.loadForUpdate(purpose);
    act(ring);
    await table.save(ring);
    await keyring.refresh();
  }
  const gesture = () => ({ at: clock.now(), by: "staff-1" });

  return {
    clock,
    vault,
    table,
    source,
    maker,
    keyring,
    signer: new Ed25519TicketSigner(keyring),
    published: new Ed25519VerificationKeys(keyring),
    deposited: new Ed25519DepositedTickets(keyring),
    access: new HmacAccessTokens(keyring),
    guests: new HmacGuestLinkTokens(keyring),
    kidOf: (purpose: TicketingKeyPurpose) =>
      table.rows.filter((row) => row.purpose === purpose).at(-1)?.id ?? "",
    rotate: (purpose: TicketingKeyPurpose) =>
      change(purpose, (ring) => {
        ring.rotate(maker, gesture());
      }),
    withdraw: (purpose: TicketingKeyPurpose, id: string) =>
      change(purpose, (ring) => {
        ring.withdraw(id, maker, gesture());
      }),
  };
}

/** Une scène dont les deux premières clés sont créées. */
export async function readyKeyScene() {
  const scene = keyScene();
  await scene.keyring.retryIfMissing();
  return scene;
}
