import type {
  AdminOrderCompanyView,
  AdminOrderCustomerView,
  CompanyMemberRole,
} from "@lfd/contracts";

/**
 * **Qui a passé une commande**, pour le détail staff — ce que `OrderView` ne
 * porte pas, parce que la vue client n'a pas à transporter l'e-mail et le
 * téléphone de son propre auteur.
 *
 * Un port à part et non une méthode de plus sur `OrderReader` (ISP) : seul le
 * détail staff le lit. Tout vit dans le commerce (`orders`, `users`,
 * `companies`) ; le nom d'un membre de l'équipe, lui, se lit à l'annuaire
 * staff par son propre port.
 */
export abstract class AdminOrderAuthorReader {
  /** `null` = commande inconnue. */
  abstract authorOf(orderId: string): Promise<AdminOrderAuthor | null>;
}

/** Un client qui a fait un geste, nommé et situé dans son espace. */
export interface OrderCustomerActor {
  readonly kind: "customer";
  readonly name: string | null;
  readonly role: CompanyMemberRole | null;
  readonly enseigne: string | null;
  readonly site: string | null;
}

/** Qui a fait un geste : l'équipe (par sa fiche), un client, ou personne. */
export type OrderActor =
  | { readonly kind: "staff"; readonly staffId: string | null }
  | OrderCustomerActor
  | { readonly kind: "automatic" };

/** Un geste daté. */
export interface OrderTrailStep {
  readonly at: Date | null;
  readonly by: OrderActor;
}

/** La prise, les modifications (de la plus ancienne à la plus récente), l'annulation. */
export interface OrderTrail {
  readonly placedBy: OrderActor;
  readonly revisions: readonly OrderTrailStep[];
  readonly cancellation: OrderTrailStep | null;
}

export interface AdminOrderAuthor {
  readonly customer: AdminOrderCustomerView;
  readonly company: AdminOrderCompanyView | null;
  /** Référence d'annuaire du membre de l'équipe qui l'a saisie, ou `null`. */
  readonly placedByStaffId: string | null;
  /** Qui a pris, modifié et annulé la commande. */
  readonly trail: OrderTrail;
}
