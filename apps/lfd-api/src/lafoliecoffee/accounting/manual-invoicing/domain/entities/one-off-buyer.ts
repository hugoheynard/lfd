import { InvalidManualInvoicingReferenceError } from "../errors/manual-invoicing-reference-errors.js";

/** Un pro hors annuaire, ou un particulier. Des VALEURS écrites (`one_off_buyer.kind`). */
export const ONE_OFF_BUYER_KINDS = ["business", "person"] as const;
export type OneOffBuyerKind = (typeof ONE_OFF_BUYER_KINDS)[number];

/**
 * Le compte client de l'export VE3 (`plan-facture-libre.md`, § 2.10) :
 * `common` — « clients divers », le compte commun réglé sur la société
 * émettrice —, `own`, un code à lui, ou `retail` : sa vente est déjà dans
 * l'export, ses factures n'y entrent jamais. Des VALEURS écrites.
 */
export const ONE_OFF_LEDGER_CHOICES = ["common", "own", "retail"] as const;
export type OneOffLedgerChoice = (typeof ONE_OFF_LEDGER_CHOICES)[number];

/** Les choix qu'admet l'acheteur d'une facture libre : jamais `retail`. */
export type ManualLedgerChoice = Exclude<OneOffLedgerChoice, "retail">;

const SIREN_PATTERN = /^[0-9]{9}$/u;
const COUNTRY_PATTERN = /^[A-Z]{2}$/u;
/** Une adresse e-mail plausible : une arobase, un domaine à point, aucun blanc. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
/** La longueur maximale d'une adresse (RFC 5321). */
const EMAIL_MAX_LENGTH = 254;

/** L'identité saisie d'un acheteur ponctuel, et le choix de son compte. */
export interface OneOffBuyerState {
  readonly id: string;
  readonly kind: OneOffBuyerKind;
  readonly name: string;
  /** `null` pour un particulier. */
  readonly legalForm: string | null;
  /** Neuf chiffres pour un pro ; `null` pour un particulier. */
  readonly siren: string | null;
  /** `null` : sans numéro (un particulier, ou un pro qui n'en a pas). */
  readonly vatNumber: string | null;
  /** Les lignes d'adresse, prêtes à imprimer, sans le pays. */
  readonly addressLines: readonly string[];
  /** ISO 3166-1 alpha-2 (`FR`), saisi en champ — jamais deviné de l'adresse. */
  readonly countryCode: string;
  /**
   * L'adresse où part l'e-mail « Votre facture » ; `null` : facultative, et
   * sans elle rien ne part — la comptabilité remet le PDF.
   */
  readonly email: string | null;
  readonly legalEntityId: string;
  readonly ledgerChoice: OneOffLedgerChoice;
  /**
   * La commande dont la vente lui est facturée : `retail` seulement, et une
   * seule facture par vente. Absente ou `null` : l'acheteur d'une facture libre.
   */
  readonly orderId?: string | null;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
}

/** Ce qu'on saisit pour facturer une vente à un particulier. */
export type RetailBuyerInput = Pick<
  OneOffBuyerState,
  | "id"
  | "name"
  | "addressLines"
  | "countryCode"
  | "email"
  | "legalEntityId"
  | "createdAt"
  | "createdByStaffId"
> & { readonly orderId: string };

/**
 * **Un acheteur ponctuel** (`plan-facture-libre.md`, § 2.3) : un pro hors
 * annuaire ou un particulier, saisi par la comptabilité pour une facture
 * libre. Son identifiant est le `payer_company_id` de ses factures : deux
 * particuliers sont deux payeurs, jamais une même clé. Il ne se supprime pas
 * (`one_off_buyer_kept`).
 *
 * Il refuse ce que la loi et le Factur-X exigent de connaître à la création :
 * un nom, une adresse et un pays ; le SIREN d'un pro ; ni SIREN, ni TVA, ni
 * forme pour un particulier. La TVA intracommunautaire selon la forme se juge
 * à l'émission, comme pour une société de l'annuaire.
 */
export class OneOffBuyer {
  private constructor(private readonly state: OneOffBuyerState) {}

  /** @throws {InvalidManualInvoicingReferenceError} une donnée manquante ou mal formée, nommée. */
  static register(state: OneOffBuyerState): OneOffBuyer {
    return new OneOffBuyer(validated(state));
  }

  /**
   * L'acheteur de la facture d'une vente à un particulier : une personne, dont
   * les pièces n'entrent jamais dans l'export comptable, rattachée à SA commande.
   *
   * @throws {InvalidManualInvoicingReferenceError} une donnée manquante ou mal formée, nommée.
   */
  static registerForSale(input: RetailBuyerInput): OneOffBuyer {
    return OneOffBuyer.register({
      ...input,
      kind: "person",
      legalForm: null,
      siren: null,
      vatNumber: null,
      ledgerChoice: "retail",
    });
  }

  /** Relit un acheteur persisté ; son identité revalide sa forme. */
  static restore(state: OneOffBuyerState): OneOffBuyer {
    return new OneOffBuyer(validated(state));
  }

  get id(): string {
    return this.state.id;
  }

  toState(): OneOffBuyerState {
    return this.state;
  }
}

function refused(reason: string): InvalidManualInvoicingReferenceError {
  return new InvalidManualInvoicingReferenceError("acheteur ponctuel", reason);
}

/** Un champ facultatif : vide s'écrit `null`. */
function optional(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function validated(state: OneOffBuyerState): OneOffBuyerState {
  const name = state.name.trim();
  if (name === "") {
    throw refused("le nom est vide : saisir la raison sociale, ou le nom et le prénom.");
  }
  const addressLines = state.addressLines.map((line) => line.trim()).filter((line) => line !== "");
  if (addressLines.length === 0) {
    throw refused("l'adresse est vide : elle s'imprime sur la facture, la saisir.");
  }
  const countryCode = state.countryCode.trim().toUpperCase();
  if (!COUNTRY_PATTERN.test(countryCode)) {
    throw refused(
      `« ${state.countryCode} » n'est pas un pays : choisir un code à deux lettres (FR).`,
    );
  }
  if (!ONE_OFF_LEDGER_CHOICES.includes(state.ledgerChoice)) {
    throw refused("choisir son compte : « clients divers » ou un code à lui.");
  }
  if ((state.orderId ?? null) !== null && state.ledgerChoice !== "retail") {
    throw refused("seul l'acheteur d'une vente à un particulier est rattaché à une commande.");
  }
  const identity = state.kind === "business" ? businessIdentity(state) : personIdentity(state);
  return { ...state, ...identity, name, addressLines, countryCode, email: emailOf(state.email) };
}

function emailOf(entered: string | null): string | null {
  const email = optional(entered);
  if (email !== null && (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email))) {
    throw refused(
      `« ${email} » n'est pas une adresse e-mail : la corriger, ou la laisser vide (le PDF se remettra à la main).`,
    );
  }
  return email;
}

function businessIdentity(
  state: OneOffBuyerState,
): Pick<OneOffBuyerState, "legalForm" | "siren" | "vatNumber"> {
  const siren = state.siren?.replace(/\s/gu, "") ?? "";
  if (!SIREN_PATTERN.test(siren)) {
    throw refused(
      "un professionnel porte son SIREN (neuf chiffres) : le saisir, ou choisir « particulier ».",
    );
  }
  return { legalForm: optional(state.legalForm), siren, vatNumber: optional(state.vatNumber) };
}

function personIdentity(
  state: OneOffBuyerState,
): Pick<OneOffBuyerState, "legalForm" | "siren" | "vatNumber"> {
  if (state.kind !== "person") {
    throw refused(
      `la sorte ${String(state.kind)} est inconnue : choisir professionnel ou particulier.`,
    );
  }
  if (
    optional(state.siren) !== null ||
    optional(state.vatNumber) !== null ||
    optional(state.legalForm) !== null
  ) {
    throw refused(
      "un particulier n'a ni SIREN, ni numéro de TVA, ni forme juridique : les retirer, ou choisir « professionnel ».",
    );
  }
  return { legalForm: null, siren: null, vatNumber: null };
}
