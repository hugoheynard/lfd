import type { PortfolioPulse } from "@lfd/backoffice-contracts";

/**
 * La **bande de stabilité** : en dessous, on ne bouge pas, on respire.
 *
 * Sans elle, un compte à +3 % serait rangé « en croissance » et la colonne du
 * milieu resterait vide — le tableau dirait alors que tout bouge tout le temps,
 * ce qui revient à ne rien dire. 10 % est un point de départ à ajuster une fois
 * qu'on aura vu ce que les chiffres racontent vraiment.
 */
const FLAT_BAND = 0.1;

/** Ce qu'un compte a pesé sur chacune des deux fenêtres, en centimes. */
export interface AccountRevenueWindows {
  readonly previousCents: number;
  readonly currentCents: number;
}

/**
 * Réunit le chiffre d'affaires des sous-comptes sous leur compte principal (pur).
 *
 * Un groupe est UN client : si un de ses sites baisse pendant qu'un autre monte
 * d'autant, le client est stable. Le rattachement est celui d'aujourd'hui, pour
 * les deux fenêtres : un site rattaché entre-temps ne fabrique pas une hausse.
 *
 * @param revenue le CA par société, en centimes.
 * @param principals le compte principal de chaque sous-compte.
 */
export function revenueByAccount(
  revenue: ReadonlyMap<string, number>,
  principals: ReadonlyMap<string, string>,
): Map<string, number> {
  const accounts = new Map<string, number>();
  for (const [companyId, cents] of revenue) {
    const accountId = principals.get(companyId) ?? companyId;
    accounts.set(accountId, (accounts.get(accountId) ?? 0) + cents);
  }
  return accounts;
}

/**
 * Range chaque compte selon **sa propre** variation (pur).
 *
 * Un compte qui n'a rien pesé sur aucune des deux fenêtres est **écarté** : il
 * n'est pas stable, il est absent. Le compter comme stable remplirait la colonne
 * du milieu de tous les dormants du fichier, et le chiffre ne voudrait plus rien
 * dire.
 *
 * Partir de zéro compte comme une croissance, et tomber à zéro comme une baisse
 * — ce sont les deux mouvements qu'un commercial veut voir en premier.
 */
export function classifyPulse(accounts: readonly AccountRevenueWindows[]): PortfolioPulse {
  let growing = 0;
  let flat = 0;
  let shrinking = 0;

  for (const account of accounts) {
    const { previousCents, currentCents } = account;
    if (previousCents === 0 && currentCents === 0) {
      continue;
    }
    if (previousCents === 0) {
      growing += 1;
      continue;
    }
    const variation = (currentCents - previousCents) / previousCents;
    if (variation > FLAT_BAND) {
      growing += 1;
    } else if (variation < -FLAT_BAND) {
      shrinking += 1;
    } else {
      flat += 1;
    }
  }

  return { growing, flat, shrinking };
}
