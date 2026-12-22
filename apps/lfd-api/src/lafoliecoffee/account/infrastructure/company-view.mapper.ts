import type { Prisma } from "../../../platform/database/client/client.js";
import type { CustomerRole } from "../../../platform/database/client/client.js";
import type { CompanyView, ContactView } from "../domain/ports/account.reader.js";
import { isPublicFormeJuridique } from "../domain/value-objects/public-nature.js";
import { requiresVatNumber } from "../domain/value-objects/vat-liability.js";
import { holderEmailOf, OWNER_ACCOUNT_EMAIL } from "./holder-email.projection.js";
import {
  accountStanding,
  creditStandingOf,
  type AccountSettlementStanding,
} from "../../shared/account-settlement/account-settlement.js";

/** La période « maison » en cours d'une société, s'il y en a une. */
const IN_HOUSE_LIVE = {
  where: { withdrawnAt: null },
  select: { id: true },
  take: 1,
} as const;

/**
 * Ce qu'une `CompanyView` lit d'une société — UNE sélection pour les deux
 * listes de `GET /me` : les sociétés propres et les sites atteints par
 * héritage (S6, `documentation/comptes-client/entrer-dans-ses-sites.md`,
 * « Ce que sert `GET /me` »). Deux copies divergeraient, et la boutique lit les deux de la même façon.
 */
export const COMPANY_VIEW_SELECT = {
  id: true,
  reference: true,
  raisonSociale: true,
  enseigne: true,
  formeJuridique: true,
  siret: true,
  siren: true,
  vatNumber: true,
  status: true,
  grantedTerms: true,
  requestedTerm: true,
  directDebitBlockedAt: true,
  // Sa période « maison » en cours : la nature d'un restaurant à nous.
  inHouse: IN_HOUSE_LIVE,
  preferredFulfillmentMethod: true,
  preferredPickupAddressId: true,
  preferredDeliveryAddressId: true,
  deliverySignatureRequired: true,
  kbisFileName: true,
  kbisUploadedAt: true,
  kbisCertifiedAt: true,
  // Contact principal, aplati sur la société.
  contactPrenom: true,
  contactNom: true,
  contactFonction: true,
  contactEmail: true,
  contactTelephone: true,
  // L'adresse du détenteur se lit sur son compte (`holderEmailOf`).
  memberships: OWNER_ACCOUNT_EMAIL,
  // Le principal suivi en `billing` (période ouverte) : c'est le PAYEUR. Sa
  // nature décide de la carte, et son crédit décide du « au compte » — la
  // passation lit le même payeur (`accountStanding`). Une période s'ouvre et
  // se ferme à l'instant du geste : ouverte veut dire en cours.
  follows: {
    where: { aspect: "billing", validTo: null },
    select: {
      parentId: true,
      parent: {
        select: {
          status: true,
          formeJuridique: true,
          grantedTerms: true,
          directDebitBlockedAt: true,
          inHouse: IN_HOUSE_LIVE,
          enseigne: true,
          raisonSociale: true,
        },
      },
    },
  },
  contacts: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      prenom: true,
      nom: true,
      fonction: true,
      email: true,
      telephone: true,
      role: true,
    },
  },
} as const satisfies Prisma.CompanySelect;

/** Une société telle que {@link COMPANY_VIEW_SELECT} la lit. */
export type CompanyViewRow = Prisma.CompanyGetPayload<{ select: typeof COMPANY_VIEW_SELECT }>;

/**
 * La ligne → la vue, avec le rôle que l'appelant a établi : celui de la
 * membership pour une société propre, le rôle EFFECTIF pour un site atteint.
 */
export function toCompanyView(role: CustomerRole, company: CompanyViewRow): CompanyView {
  // Un site facturé chez son principal règle selon le crédit du principal :
  // c'est lui qui reçoit la facture et le prélèvement.
  const payer = company.follows[0]?.parent ?? company;
  return {
    id: company.id,
    reference: company.reference,
    raisonSociale: company.raisonSociale,
    enseigne: company.enseigne,
    formeJuridique: company.formeJuridique,
    siret: company.siret,
    siren: company.siren,
    vatNumber: company.vatNumber,
    vatNumberRequired: requiresVatNumber(company.formeJuridique),
    status: company.status,
    grantedTerms: payer.grantedTerms,
    requestedTerm: company.requestedTerm,
    directDebitBlocked: payer.directDebitBlockedAt !== null,
    payerIsPublic: isPublicFormeJuridique(payer.formeJuridique),
    payerIsInHouse: payer.inHouse.length > 0,
    billedByParent: company.follows.length > 0,
    payerName: payerNameOf(company.follows[0]?.parent ?? null),
    fulfillmentPreference: {
      method: company.preferredFulfillmentMethod,
      pickupAddressId: company.preferredPickupAddressId,
      deliveryAddressId: company.preferredDeliveryAddressId,
      signatureRequired: company.deliverySignatureRequired,
    },
    role,
    // Le contact principal EST le détenteur : son rôle n'est pas choisi, il
    // est constaté — d'où `null` ici plutôt qu'une valeur à maintenir.
    primaryContact: {
      id: null,
      role: null,
      firstName: company.contactPrenom,
      lastName: company.contactNom,
      fonction: company.contactFonction,
      email: holderEmailOf(company),
      phone: company.contactTelephone,
    },
    contacts: company.contacts.map(toContactView),
    // KBIS présent seulement si un fichier a été déposé ; certifié = ce
    // fichier a été validé par le staff (indépendant de status).
    kbis:
      company.kbisFileName !== null && company.kbisUploadedAt !== null
        ? {
            fileName: company.kbisFileName,
            uploadedAt: company.kbisUploadedAt.toISOString(),
            certified: company.kbisCertifiedAt !== null,
          }
        : null,
  };
}

/** L'enseigne du principal qui facture, sinon sa raison sociale ; `null` sans principal. */
function payerNameOf(
  parent: { readonly enseigne: string; readonly raisonSociale: string } | null,
): string | null {
  if (parent === null) {
    return null;
  }
  return parent.enseigne.trim() !== "" ? parent.enseigne : parent.raisonSociale;
}

/** Une ligne de contact additionnel → la vue (renommage prenom→firstName, etc.). */
function toContactView(row: CompanyViewRow["contacts"][number]): ContactView {
  return {
    id: row.id,
    firstName: row.prenom,
    lastName: row.nom,
    fonction: row.fonction,
    email: row.email,
    phone: row.telephone,
    role: row.role,
  };
}

/**
 * **Le règlement au compte que la passation accorderait** à cette société —
 * par `accountStanding`, la fonction même qui jugera la commande, sur ce que
 * la ligne a déjà lu (la société, et le principal qu'elle suit en
 * facturation : le payeur). Aucune lecture de plus.
 */
export function accountSettlementOf(company: CompanyViewRow): Promise<AccountSettlementStanding> {
  const follow = company.follows[0] ?? null;
  const parties = new Map<string, SettlingParty>([[company.id, settlingPartyOf(company)]]);
  if (follow !== null) {
    parties.set(follow.parentId, settlingPartyOf(follow.parent));
  }
  return accountStanding(
    {
      companyStatusOf: (id) => Promise.resolve(parties.get(id)?.status ?? null),
      settlesOnAccount: (id) => Promise.resolve(creditStandingOf(parties.get(id) ?? null)),
    },
    { companyId: company.id, payerId: follow?.parentId ?? company.id },
  );
}

interface SettlingParty {
  readonly status: string;
  readonly grantedTerms: readonly string[];
  readonly directDebitBlocked: boolean;
}

function settlingPartyOf(row: {
  readonly status: string;
  readonly grantedTerms: readonly string[];
  readonly directDebitBlockedAt: Date | null;
}): SettlingParty {
  return {
    status: row.status,
    grantedTerms: row.grantedTerms,
    directDebitBlocked: row.directDebitBlockedAt !== null,
  };
}
