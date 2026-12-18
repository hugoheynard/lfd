import { Global, Module } from "@nestjs/common";

import { DebtorMandateReader } from "../../../lafoliecoffee/accounting/domain/ports/debtor-mandate.reader.js";
import { CollectionMandatesReader } from "../../../lafoliecoffee/accounting/domain/ports/collection-mandates.reader.js";
import { MandateStandingsReader } from "../../../lafoliecoffee/accounting/domain/ports/mandate-standings.reader.js";
import { PrismaMandateStandingsReader } from "../../../lafoliecoffee/payments/infrastructure/prisma-mandate-standings.reader.js";
import { MandateRecheckReader } from "../../../lafoliecoffee/accounting/domain/ports/mandate-recheck.reader.js";
import { AccountsForBankExportReader } from "../../../lafoliecoffee/accounting/domain/ports/accounts-for-bank-export.reader.js";
import { MandatesForBankExportReader } from "../../../lafoliecoffee/accounting/domain/ports/mandates-for-bank-export.reader.js";
import {
  PrismaCollectionMandatesReader,
  PrismaMandateRecheckReader,
} from "../../../lafoliecoffee/payments/infrastructure/prisma-collection-mandates.reader.js";
import { PrismaDebtorMandateReader } from "../../../lafoliecoffee/payments/infrastructure/prisma-debtor-mandate.reader.js";
import { PrismaAccountsForBankExportReader } from "../../../lafoliecoffee/payments/infrastructure/prisma-accounts-for-bank-export.reader.js";
import { PrismaMandatesForBankExportReader } from "../../../lafoliecoffee/payments/infrastructure/prisma-mandates-for-bank-export.reader.js";

/**
 * Le fil qui relie **le lot de prélèvement aux mandats**.
 *
 * La comptabilité déclare `DebtorMandateReader` — « de qui puis-je débiter, et
 * sur quel compte ? » — et `payments` y répond, parce qu'il possède les deux
 * tables. Le câblage vit ici et pas dans l'un des deux modules : un contexte qui
 * publie un port ne doit pas connaître ceux qui le branchent, sinon la
 * dépendance revient par l'autre bout.
 *
 * `@Global` pour la même raison que les fils du fournil : le consommateur est
 * `accounting`, qui ne peut pas importer le module de `payments` sans se
 * coupler à lui. Le token reste celui de la comptabilité, donc rien de neuf
 * n'est rendu atteignable.
 *
 * ⚠️ **C'est le seul fil du dépôt qui fait sortir des IBAN en clair.** Il existe
 * parce qu'un `pain.008` en porte par construction — on ne peut pas demander à
 * une banque de débiter un compte qu'on lui tairait. Ce qui se tient, c'est que
 * rien d'autre ne les recopie sur le trajet : le CSV de contrôle les masque.
 *
 * Depuis le 2026-10-05, deux fils de plus pour le lot figé
 * (`lot-de-prelevement-fige.md`) : les mandats actifs avec leur créancier
 * (constitution) et la relecture des mandats d'un lot (dépôt).
 *
 * Depuis le 2026-10-09, un fil de plus — le second qui fait sortir des IBAN en
 * clair, pour la même raison : le fichier d'import des mandats de la banque
 * (`export-des-mandats-pour-la-banque.md`) les porte par construction. Il
 * n'est servi que sous l'écriture comptable, et n'est rangé nulle part.
 *
 * Depuis le 2026-10-23, le troisième, pour la même raison encore : le fichier
 * des comptes destinataires de la banque (`prerequis-export-ribs.md`) n'est
 * fait que d'IBAN. Même droit, même absence de rangement, et chaque
 * téléchargement est journalisé.
 */
@Global()
@Module({
  providers: [
    { provide: DebtorMandateReader, useClass: PrismaDebtorMandateReader },
    { provide: CollectionMandatesReader, useClass: PrismaCollectionMandatesReader },
    { provide: MandateStandingsReader, useClass: PrismaMandateStandingsReader },
    { provide: MandateRecheckReader, useClass: PrismaMandateRecheckReader },
    { provide: MandatesForBankExportReader, useClass: PrismaMandatesForBankExportReader },
    { provide: AccountsForBankExportReader, useClass: PrismaAccountsForBankExportReader },
  ],
  exports: [
    DebtorMandateReader,
    CollectionMandatesReader,
    MandateStandingsReader,
    MandateRecheckReader,
    MandatesForBankExportReader,
    AccountsForBankExportReader,
  ],
})
export class DebtorMandateModule {}
