import { createHash } from "node:crypto";

import { LEGAL_DOCUMENT_TITLES } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import { CustomerDocumentStore } from "../../../platform/storage/customer-document-store.js";
import { Clock } from "../../../platform/time/clock.js";
import { DurablePublisher } from "../../../platform/outbox/durable-publisher.js";
import { SalesTermsPublishedFact } from "../../../recurring/channels/commerce/index.js";
import { LegalDocumentFile } from "../domain/entities/legal-document-file.js";
import { LegalDocumentFileRepository } from "../domain/legal-document-file.repository.js";
import { LegalPdf } from "../domain/value-objects/legal-pdf.js";
import { SalesTermsRevisionReader } from "../domain/sales-terms-revision.reader.js";
import { DepositLegalDocumentFileCommand } from "./deposit-legal-document-file.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const DEPOSIT_GESTURE = "content.deposit-legal-document-file";

/**
 * Dépose un PDF de référence et rend **son identifiant** (plan
 * `legal/cgv-par-audience.md`, « Le PDF de référence »).
 *
 * L'ordre compte : l'objet R2 d'abord, la ligne ensuite. Si la ligne échoue,
 * un objet reste sans ligne — inoffensif, aucune lecture ne le désigne, et on
 * ne le supprime pas : le port `customers` n'a pas de `delete`, et c'est voulu.
 * L'inverse — une ligne qui promettrait un objet absent — rendrait un
 * téléchargement en panne.
 *
 * 🔴 Jamais écrasé : la clé dérive de l'identifiant neuf, et le PDF remplacé
 * n'est que daté (`supersededAt`). La base refuse tout le reste.
 *
 * **Le dépôt publie** (décidé par Hugo le 2026-11-25, Q-B7 du plan
 * `commandes/paniers-recurrents/les-paniers-recurrents.md`) : dans la
 * transaction du dépôt, il émet `content.sales_terms_published` — la
 * révision du texte au moment du dépôt et ce PDF figé. Tout dépôt vise un
 * texte de CGV (`SalesTermsDocument` n'en connaît pas d'autre). Un texte
 * jamais écrit n'a pas de révision : rien n'est publié, aucun panier n'a pu
 * l'accepter.
 */
@CommandHandler(DepositLegalDocumentFileCommand)
export class DepositLegalDocumentFileHandler implements ICommandHandler<
  DepositLegalDocumentFileCommand,
  string
> {
  constructor(
    private readonly files: LegalDocumentFileRepository,
    private readonly store: CustomerDocumentStore,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly revisions: SalesTermsRevisionReader,
    private readonly durable: DurablePublisher,
  ) {}

  /**
   * **Une fois par intention** : redéposer le même PDF est un geste voulu (il
   * redate le texte en vigueur), un double clic ne l'est pas. La clé de
   * l'écran est scellée avec la ligne du dépôt ; un double envoi rend le dépôt
   * déjà fait, sans ranger un second objet ni remplacer le premier.
   *
   * @throws {GestureInFlightError} la même clé est encore en vol.
   * @throws {IntentKeyReusedError} la clé a servi pour un autre fichier.
   */
  execute(command: DepositLegalDocumentFileCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: DEPOSIT_GESTURE,
        subject: intentSubject(command.document, command.bytes),
      },
      CREATED_ID_REPLAY,
      (seal) => this.deposit(command, seal),
    );
  }

  private async deposit(
    command: DepositLegalDocumentFileCommand,
    seal: (fileId: string) => Promise<void>,
  ): Promise<string> {
    const pdf = LegalPdf.create(command.bytes);
    const title = LEGAL_DOCUMENT_TITLES[command.document].fr;
    const now = this.clock.now();
    const replaced = await this.files.current(command.document);
    replaced?.supersede(now, title);
    const file = LegalDocumentFile.deposit({
      id: this.ids.next(),
      document: command.document,
      sha256: createHash("sha256").update(pdf.bytes).digest("hex"),
      sizeBytes: pdf.size,
      uploadedAt: now,
      uploadedByStaffId: command.staffUserId,
    });
    await this.store.save(file.storageKey, { bytes: pdf.bytes, contentType: "application/pdf" });
    await this.uow.run(async () => {
      await this.files.deposit(file, replaced, title);
      await this.publish(file);
      await seal(file.id);
    });
    return file.id;
  }

  /** Le fait de publication : la révision du texte, portée par ce PDF. */
  private async publish(file: LegalDocumentFile): Promise<void> {
    const revision = await this.revisions.revisionOf(file.document);
    if (revision === null || revision < 1) {
      return;
    }
    const fact = new SalesTermsPublishedFact(
      file.document,
      revision,
      file.id,
      file.storageKey,
      file.downloadFileName(),
    );
    await this.durable.publish(fact.durableFact());
  }
}
