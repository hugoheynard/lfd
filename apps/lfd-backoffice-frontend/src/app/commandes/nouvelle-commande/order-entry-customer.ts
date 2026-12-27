import {
  companyDisplayName,
  type CompanyMemberView,
  type CompanyStatus,
  type DeliveryAddressView,
} from '@lfd/contracts';
import { type CounterCustomerView } from '@lfd/backoffice-contracts';

import type { AdminCompanyDetail } from '../../comptes-clients/admin-company';

/** Un acheteur : la personne au nom de qui l'on commande — ni statut ni téléphone. */
export type OrderEntryBuyer = Pick<
  CompanyMemberView,
  'userId' | 'firstName' | 'lastName' | 'email' | 'role' | 'via'
>;

/**
 * **Le client, tel que la saisie d'une commande en a besoin** — et rien de plus.
 *
 * Deux sources s'y projettent : la fiche du Commercial (`b2b_companies:read`)
 * et le détail du Comptoir (`b2b_counter:read`). La page ne lit que ce modèle,
 * pour qu'aucun champ de la fiche — crédit, KBIS, contacts — ne redevienne une
 * dépendance de l'écran que le comptoir ouvre sans y avoir droit.
 */
export interface OrderEntryCustomer {
  readonly displayName: string;
  readonly status: CompanyStatus;
  /** Le règlement « au compte » est-il proposable ? Le serveur décide de toute façon. */
  readonly settlesOnAccount: boolean;
  /**
   * Le payeur est-il un organisme public ? Il règle au compte, facture sur
   * Chorus Pro : ni choix du règlement, ni lien de paiement par carte.
   */
  readonly payerIsPublic: boolean;
  /**
   * Le payeur est-il un de nos restaurants ? Sa commande est interne, sans
   * facturation : ni crédit ni lien — le serveur pose le régime.
   */
  readonly payerIsInHouse: boolean;
  /** Le carnet de livraison, la défaut en tête. */
  readonly addresses: readonly DeliveryAddressView[];
  readonly buyers: readonly OrderEntryBuyer[];
  /**
   * Son point de retrait préféré, ou `null` — la première règle de la
   * présélection (`preselectedPickupId`, 2026-10-15). Le comptoir ne le lit
   * pas : sa projection rend `null`, et la présélection retombe sur le seul
   * point ouvert.
   */
  readonly preferredPickupId: string | null;
}

/** Ce que la projection lit de la fiche — et elle ne lit que ça. */
export type AdminCompanyFacts = Pick<
  AdminCompanyDetail,
  | 'raisonSociale'
  | 'enseigne'
  | 'status'
  | 'payerSettlesOnAccount'
  | 'chorusServicePayerIsPublic'
  | 'payerIsInHouse'
  | 'fulfillmentPreference'
> & { readonly addresses: Pick<AdminCompanyDetail['addresses'], 'deliveries'> };

/**
 * La fiche du Commercial, projetée. `settlesOnAccount` y est le miroir de la
 * règle serveur : société active, et crédit du PAYEUR — le principal d'un site
 * facturé chez lui — accordé sans prélèvement suspendu.
 */
export function customerFromAdminCompany(
  company: AdminCompanyFacts,
  members: readonly CompanyMemberView[],
): OrderEntryCustomer {
  return {
    displayName: companyDisplayName(company),
    status: company.status,
    settlesOnAccount: company.status === 'active' && company.payerSettlesOnAccount,
    // Le serveur tranche sur le PAYEUR : un site « de cette société » n'a pas
    // de forme à lui, et sa mairie est publique. Une régie, compte pro
    // ordinaire, n'est pas publique et garde la carte. La forme du site ne compte
    // pas : il dit « public » du seul payeur.
    payerIsPublic: company.chorusServicePayerIsPublic,
    payerIsInHouse: company.payerIsInHouse ?? false,
    addresses: company.addresses.deliveries,
    // Toute personne rattachée, au site ou à son principal, peut porter une commande de l'équipe, invitation
    // acceptée ou non (décidé par Hugo le 2026-11-23) ; seul un compte
    // désactivé ne porte plus rien, et le serveur le refuserait.
    buyers: members.filter((member) => member.status !== 'disabled'),
    preferredPickupId: company.fulfillmentPreference.pickupAddressId,
  };
}

/**
 * Le détail du Comptoir, projeté. `settlesOnAccount` y arrive CALCULÉ : le
 * comptoir ne lit ni le crédit accordé ni le blocage du prélèvement.
 */
export function customerFromCounter(customer: CounterCustomerView): OrderEntryCustomer {
  return {
    displayName: companyDisplayName({
      raisonSociale: customer.name,
      enseigne: customer.tradeName,
    }),
    status: customer.status,
    settlesOnAccount: customer.settlesOnAccount,
    payerIsPublic: customer.payerIsPublic,
    payerIsInHouse: customer.payerIsInHouse,
    addresses: customer.deliveryAddresses,
    buyers: customer.buyers,
    preferredPickupId: null,
  };
}
