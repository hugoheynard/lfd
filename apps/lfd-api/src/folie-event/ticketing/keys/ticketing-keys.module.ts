import { Module } from "@nestjs/common";

import { FirstTicketingKeys } from "./application/first-ticketing-keys.js";
import { ListTicketingKeysHandler } from "./application/list-ticketing-keys.js";
import { RotateTicketingKeyHandler } from "./application/rotate-ticketing-key.js";
import { TicketingKeysApplied } from "./application/ticketing-keys-applied.js";
import { WithdrawTicketingKeyHandler } from "./application/withdraw-ticketing-key.js";
import { AccessTokens } from "./domain/access-tokens.js";
import { GuestLinkTokens } from "./domain/guest-link-tokens.js";
import { DepositedTickets } from "./domain/ports/deposited-tickets.js";
import { IssuingKeys } from "./domain/ports/issuing-keys.js";
import { TicketingKeyMaker } from "./domain/ports/ticketing-key-maker.js";
import { TicketingKeyRingRepository } from "./domain/ports/ticketing-key-ring.repository.js";
import { TicketingKeyRingsReader } from "./domain/ports/ticketing-key-rings.reader.js";
import { TicketingKeysUpkeep } from "./domain/ports/ticketing-keys-upkeep.js";
import { TicketSigner } from "./domain/ticket-signer.js";
import { TicketVerificationKeys } from "./domain/ticket-verification-keys.js";
import { CryptoTicketingKeyMaker } from "./infrastructure/crypto-ticketing-key-maker.js";
import { Ed25519DepositedTickets } from "./infrastructure/ed25519-deposited-tickets.js";
import { Ed25519TicketSigner } from "./infrastructure/ed25519-ticket-signer.js";
import { Ed25519VerificationKeys } from "./infrastructure/ed25519-verification-keys.js";
import { HmacAccessTokens } from "./infrastructure/hmac-access-tokens.js";
import { HmacGuestLinkTokens } from "./infrastructure/hmac-guest-link-tokens.js";
import { AccessLinkKeys, TicketQrKeys } from "./infrastructure/key-material.js";
import {
  PrismaTicketingKeyRingRepository,
  PrismaTicketingKeySource,
  StoredTicketingKeyRings,
} from "./infrastructure/prisma-ticketing-keys.js";
import { TicketingKeySource } from "./infrastructure/ticketing-key-source.js";
import { TicketingKeyring } from "./infrastructure/ticketing-keyring.js";
import { TicketingKeysOnBoot } from "./infrastructure/ticketing-keys.on-boot.js";

/**
 * **Les clés de la billetterie** (`documentation/folie-event/plan-cles-des-billets.md`,
 * § 4), dans un module à elles : la billetterie et ses lectures pour le programme
 * l'importent toutes les deux, et partagent donc le même trousseau. Chacune le
 * sien, et un report de séance enverrait des QR signés d'une clé retirée.
 *
 * Ne pas monter ces adaptateurs ailleurs : `useExisting` les fait tous lire le
 * trousseau d'ici. Le contrôleur des gestes se monte dans la billetterie, qui
 * porte le préfixe `/folie-event`.
 */
@Module({
  providers: [
    { provide: TicketingKeyMaker, useClass: CryptoTicketingKeyMaker },
    { provide: TicketingKeyRingRepository, useClass: PrismaTicketingKeyRingRepository },
    { provide: TicketingKeySource, useClass: PrismaTicketingKeySource },
    { provide: TicketingKeyRingsReader, useClass: StoredTicketingKeyRings },
    FirstTicketingKeys,
    TicketingKeyring,
    TicketingKeysOnBoot,
    { provide: TicketQrKeys, useExisting: TicketingKeyring },
    { provide: AccessLinkKeys, useExisting: TicketingKeyring },
    { provide: TicketingKeysUpkeep, useExisting: TicketingKeyring },
    { provide: IssuingKeys, useExisting: TicketingKeyring },
    { provide: TicketSigner, useClass: Ed25519TicketSigner },
    { provide: TicketVerificationKeys, useClass: Ed25519VerificationKeys },
    { provide: DepositedTickets, useClass: Ed25519DepositedTickets },
    { provide: AccessTokens, useClass: HmacAccessTokens },
    { provide: GuestLinkTokens, useClass: HmacGuestLinkTokens },
    TicketingKeysApplied,
    ListTicketingKeysHandler,
    RotateTicketingKeyHandler,
    WithdrawTicketingKeyHandler,
  ],
  exports: [
    AccessLinkKeys,
    TicketingKeysUpkeep,
    IssuingKeys,
    TicketSigner,
    TicketVerificationKeys,
    DepositedTickets,
    AccessTokens,
    GuestLinkTokens,
  ],
})
export class TicketingKeysModule {}
