import { Injectable } from "@nestjs/common";

import {
  COMPANY_BUYER_KIND,
  type InvoiceBuyer,
  type InvoiceBuyerKind,
} from "../../../../invoicing/channels/body/index.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { LedgerCodeRegisterRepository } from "../../domain/ports/ledger-code-register.repository.js";
import { StatementBuyerReader } from "../../domain/ports/statement-buyer.reader.js";
import { LedgerCode } from "../../domain/value-objects/ledger-code.js";
import { OneOffBuyer } from "../domain/entities/one-off-buyer.js";
import {
  ManualInvoiceCompanyNotFoundError,
  OneOffBuyerNotFoundError,
  OneOffLedgerCodeUnproposableError,
  RetailBuyerInManualInvoiceError,
  SundryCustomersCodeMissingError,
} from "../domain/errors/manual-invoice-issuance-errors.js";
import {
  OneOffBuyerRepository,
  OneOffBuyersReader,
} from "../domain/ports/one-off-buyer.repository.js";
import type { ManualInvoiceSettings } from "../domain/value-objects/manual-invoice-settings.js";
import {
  invoiceBuyerKindOf,
  oneOffInvoiceBuyer,
} from "../domain/services/one-off-invoice-buyer.js";
import type { ManualInvoiceBuyerPayload } from "@lfd/backoffice-contracts";

/** L'acheteur que la facture fige, et sa sorte. */
export interface ResolvedManualBuyer {
  readonly buyer: InvoiceBuyer;
  readonly kind: InvoiceBuyerKind;
}

/** Ce que la résolution sait de l'entité et du geste. */
export interface BuyerResolutionContext {
  readonly settings: ManualInvoiceSettings;
  readonly entityName: string;
  readonly staffId: string;
  readonly at: Date;
}

/**
 * **L'acheteur d'une facture libre** (`plan-facture-libre.md`, § 2.3,
 * § 2.10) : un client de l'annuaire, relu en base ; ou un acheteur ponctuel,
 * créé ici avec son choix comptable — « clients divers », qui exige le code
 * réglé sur l'entité, ou un code à lui, proposé depuis son nom et figé au
 * registre des codes (`payer_kind = 'one_off'`).
 *
 * À appeler sous l'unité de travail de l'émission : un refus de l'émission
 * défait l'acheteur et son code avec la facture.
 */
@Injectable()
export class ManualInvoiceBuyers {
  constructor(
    private readonly companies: StatementBuyerReader,
    private readonly oneOffs: OneOffBuyerRepository,
    private readonly knownOneOffs: OneOffBuyersReader,
    private readonly registers: LedgerCodeRegisterRepository,
    private readonly ids: IdGenerator,
  ) {}

  /**
   * @throws {ManualInvoiceCompanyNotFoundError} le client est absent de l'annuaire.
   * @throws {InvalidManualInvoicingReferenceError} l'acheteur saisi est incomplet.
   * @throws {SundryCustomersCodeMissingError} « clients divers » sans code réglé.
   * @throws {OneOffLedgerCodeUnproposableError} le nom ne donne aucun code.
   * @throws {OneOffBuyerNotFoundError} le ponctuel repris est inconnu, ou d'une autre société.
   * @throws {RetailBuyerInManualInvoiceError} le ponctuel repris est celui d'une vente à un particulier.
   */
  async resolve(
    payload: ManualInvoiceBuyerPayload,
    legalEntityId: string,
    context: BuyerResolutionContext,
  ): Promise<ResolvedManualBuyer> {
    if (payload.kind === "company") {
      const buyer = (await this.companies.buyersOf([payload.companyId])).get(payload.companyId);
      if (buyer === undefined) {
        throw new ManualInvoiceCompanyNotFoundError(payload.companyId);
      }
      return { buyer, kind: COMPANY_BUYER_KIND };
    }
    if (payload.kind === "one_off_existing") {
      return this.existing(payload.oneOffBuyerId, legalEntityId, context);
    }
    const entered = payload.buyer;
    const oneOff = OneOffBuyer.register({
      id: this.ids.next(),
      kind: entered.kind,
      name: entered.name,
      legalForm: entered.legalForm ?? null,
      siren: entered.siren ?? null,
      vatNumber: entered.vatNumber ?? null,
      addressLines: entered.addressLines,
      countryCode: entered.countryCode,
      email: entered.email ?? null,
      legalEntityId,
      ledgerChoice: entered.ledgerChoice,
      createdAt: context.at,
      createdByStaffId: context.staffId,
    });
    const state = oneOff.toState();
    if (state.ledgerChoice === "common" && context.settings.sundryCustomersLedgerCode === null) {
      throw new SundryCustomersCodeMissingError(context.entityName);
    }
    await this.oneOffs.create(oneOff);
    if (state.ledgerChoice === "own") {
      await this.registerOwnCode(oneOff, context);
    }
    return { buyer: oneOffInvoiceBuyer(state), kind: invoiceBuyerKindOf(state) };
  }

  /**
   * Un ponctuel déjà saisi, repris tel quel : le même payeur, donc le même
   * code comptable — rien n'est créé, rien n'est inscrit au registre.
   */
  private async existing(
    oneOffBuyerId: string,
    legalEntityId: string,
    context: BuyerResolutionContext,
  ): Promise<ResolvedManualBuyer> {
    const [state] = await this.knownOneOffs.byIds([oneOffBuyerId]);
    if (state === undefined || state.legalEntityId !== legalEntityId) {
      throw new OneOffBuyerNotFoundError(oneOffBuyerId);
    }
    if (state.ledgerChoice === "retail") {
      throw new RetailBuyerInManualInvoiceError(state.name);
    }
    if (state.ledgerChoice === "common" && context.settings.sundryCustomersLedgerCode === null) {
      throw new SundryCustomersCodeMissingError(context.entityName);
    }
    return { buyer: oneOffInvoiceBuyer(state), kind: invoiceBuyerKindOf(state) };
  }

  /** Le code proposé depuis le nom, figé pour toujours, avec le SIREN d'un pro. */
  private async registerOwnCode(
    oneOff: OneOffBuyer,
    context: BuyerResolutionContext,
  ): Promise<void> {
    const state = oneOff.toState();
    const payer = {
      payerCompanyId: state.id,
      payerKind: "one_off" as const,
      legalName: state.name,
      siren: state.siren,
    };
    const register = await this.registers.loadForUpdate();
    const [proposal] = register.proposalsFor([payer]);
    const code = proposal?.code ?? null;
    if (code === null) {
      throw new OneOffLedgerCodeUnproposableError(state.name);
    }
    register.assign(payer, LedgerCode.of(code));
    await this.registers.save(register, { staffId: context.staffId, at: context.at });
  }
}
