import type { CounterCustomerBuyer, CounterCustomerCard } from "@lfd/backoffice-contracts";

export type { CounterCustomerCard } from "@lfd/backoffice-contracts";

/**
 * La carte servie au détail : celle d'un compte ouvert au comptoir porte
 * aussi son acheteur d'ouverture (§ 3.1), une fiche invité sans
 * rattachement — absent partout ailleurs.
 */
export type CounterCustomerDetailCard = CounterCustomerCard & {
  readonly openingBuyer?: CounterCustomerBuyer;
};

/**
 * Port de **lecture** du Comptoir (ISP : distinct de `CompanyRepository`, qui
 * écrit, et d'`AdminCompanyReader`, qui sert la fiche entière).
 *
 * Il ne rend que la **carte** d'une société `active` — le seul statut qui
 * commande au prix pro. Cross-tenant par nature : le vendeur sert tous les
 * clients, gardé en amont par `@AdminSurface("b2b_counter")`. Plan :
 * `documentation/comptoir/architecture-commande-au-comptoir.md`.
 */
export abstract class CounterCustomerReader {
  /** Les sociétés actives, par enseigne puis raison sociale. */
  abstract listActive(): Promise<readonly CounterCustomerCard[]>;

  /**
   * La carte d'une société **active**, ou `null` — inconnue et non active se
   * confondent ici : le comptoir ne distingue pas un compte suspendu d'un
   * compte absent. Un compte ouvert au comptoir (`counter_opened`) se sert
   * aussi : le comptoir le saisit dès son ouverture (`plan-comptes-du-comptoir.md`).
   */
  abstract activeCard(companyId: string): Promise<CounterCustomerDetailCard | null>;
}
