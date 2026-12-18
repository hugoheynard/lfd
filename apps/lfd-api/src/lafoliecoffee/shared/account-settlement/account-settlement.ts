/**
 * **La règle du règlement au compte** — une seule, lue par la passation
 * (`orders`, `settleOrder`) et servie à la boutique (`account`, la
 * `CompanyView`). La boutique ne la recalcule pas : elle lit ce que le serveur
 * a jugé avec la fonction même qui jugera la commande, pour ne plus proposer
 * « Ajouter au compte » à un compte que la passation refuserait.
 *
 * Elle vit ici parce que `account` n'importe pas `orders` : une règle partagée
 * entre deux contextes du même bloc, pas du code semblable. Elle n'importe
 * rien.
 */

/** Ce que le compte dit du règlement : accordé, prélèvement bloqué, ou rien. */
export type AccountSettlementStanding = "granted" | "blocked" | "none";

/** Le statut d'une société, tel que la règle le lit : seul `active` ouvre le compte. */
export type SettlingCompanyStatus = string;

/** Ce que la règle lit, et elle seule. */
export interface AccountSettlementGuard {
  /** Le statut de cette société, ou `null` si elle est inconnue. */
  companyStatusOf(companyId: string): Promise<SettlingCompanyStatus | null>;
  /** Le crédit de ce payeur ({@link creditStandingOf}). */
  settlesOnAccount(companyId: string): Promise<AccountSettlementStanding>;
}

/** La société qui commande, et le payeur copié sur la commande. */
export interface SettlementParties {
  readonly companyId: string | null;
  /** `null` sans société ; la société elle-même quand elle paie seule. */
  readonly payerId: string | null;
}

/**
 * **Le crédit d'un payeur** : aucun terme accordé (ou payeur inconnu) → rien ;
 * un terme accordé mais le prélèvement bloqué → `blocked` (le crédit reste,
 * seul le prélèvement est suspendu) ; sinon `granted`.
 */
export function creditStandingOf(
  payer: { readonly grantedTerms: readonly string[]; readonly directDebitBlocked: boolean } | null,
): AccountSettlementStanding {
  if (payer === null || payer.grantedTerms.length === 0) {
    return "none";
  }
  return payer.directDebitBlocked ? "blocked" : "granted";
}

/**
 * Une société **active** dont le PAYEUR a un crédit accordé, et un
 * prélèvement non bloqué, peut régler au compte.
 *
 * 🔴 Les termes lus sont ceux du payeur (`sous-comptes.md` §2.3, T44) :
 * un site qui suit `billing` commande au compte de son principal. Le statut
 * lu est celui de la société qui commande — un site en attente ne commande
 * pas au compte de qui que ce soit — PUIS celui du payeur
 * ({@link settlingStatusOf}) : un principal suspendu après la passation ne
 * règle plus au compte (Hugo, 2026-11-03,
 * `documentation/comptes-client/pros-en-cours-d-inscription.md`, « La société suspendue »).
 *
 * Sans entreprise, ou entreprise non activée : jamais. Le crédit se négocie
 * avec une société cliente, pas avec un panier.
 */
export async function accountStanding(
  guard: AccountSettlementGuard,
  parties: SettlementParties,
): Promise<AccountSettlementStanding> {
  const { companyId } = parties;
  if (companyId === null) {
    return "none";
  }
  const status = await settlingStatusOf(
    guard,
    companyId,
    parties.payerId,
    await guard.companyStatusOf(companyId),
  );
  return status === "active" ? guard.settlesOnAccount(parties.payerId ?? companyId) : "none";
}

/**
 * **Le statut qui juge le crédit** : celui de la société qui commande, déjà
 * lu par l'appelant, puis celui du PAYEUR quand c'en est un autre (Hugo,
 * 2026-11-03, `pros-en-cours-d-inscription.md`, « La société suspendue »). Une suspension ne
 * touche plus qu'au crédit, et le crédit est celui du payeur : un site actif
 * dont le principal payeur est suspendu ne règle plus au compte.
 *
 * Le payeur n'est relu que s'il est distinct et que la société est active —
 * la lecture du statut d'une société qui paie seule ne double pas.
 */
export async function settlingStatusOf<S extends SettlingCompanyStatus>(
  guard: { companyStatusOf(companyId: string): Promise<S | null> },
  companyId: string,
  payerId: string | null,
  status: S | null,
): Promise<S | null> {
  if (status !== "active" || payerId === null || payerId === companyId) {
    return status;
  }
  return guard.companyStatusOf(payerId);
}
