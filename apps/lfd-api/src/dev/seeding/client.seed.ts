import type { CommandBus } from "@nestjs/cqrs";

import { ActivateCompanyByStaffCommand } from "../../lafoliecoffee/account/application/commands/activate-company.command.js";
import { GrantTermsCommand } from "../../lafoliecoffee/account/application/commands/grant-terms.command.js";
import {
  AddDeliveryAddressCommand,
  UpdateDeliveryAddressCommand,
  SaveBillingAddressCommand,
} from "../../lafoliecoffee/account/application/commands/address-commands.js";
import { PreferFulfillmentCommand } from "../../lafoliecoffee/account/application/commands/company-settings-commands.js";
import { AddCompanyContactCommand } from "../../lafoliecoffee/account/application/commands/contact-commands.js";
import { CreateCompanyCommand } from "../../lafoliecoffee/account/application/commands/create-company.command.js";
import { UpdateMyProfileCommand } from "../../lafoliecoffee/account/application/commands/update-my-profile.command.js";
import { SetCompanyBankAccountCommand } from "../../lafoliecoffee/payments/application/commands/set-company-bank-account.command.js";
import { SetMandateOptionsCommand } from "../../lafoliecoffee/payments/application/commands/set-mandate-options.command.js";
import { runWithRequestContext } from "../../platform/context/request-context.store.js";
import { newTraceId } from "../../platform/context/trace-context.js";
import {
  CustomerRole,
  DeferredTerm,
  type PrismaClient,
  UserStatus,
} from "../../platform/database/client/client.js";
import { randomUUID } from "node:crypto";

/**
 * **Le client de référence** — un seul, complet, et toujours le même.
 *
 * ## Pourquoi un seul
 *
 * La base de développement en portait 250, presque tous synthétiques, et le
 * compte du développeur s'appelait « LFC-TestComp-1 » avec une société vide.
 * Personne ne pouvait dire, en ouvrant un écran, si ce qu'il voyait était le
 * comportement du produit ou un artefact du corpus. Un seul client, réel de bout
 * en bout, rend chaque écran lisible : ce qu'il montre est ce qu'il sait faire.
 *
 * Le corpus synthétique n'est pas perdu — `pnpm seed:growth` le regénère quand
 * on travaille sur les écrans qui en ont besoin.
 *
 * ## 🔴 Par les COMMANDES, jamais par Prisma
 *
 * Ce module écrivait ses lignes en direct, et c'était deux fautes en une.
 *
 * La première est visible : l'écriture directe enjambe les invariants. Le seed
 * de la station l'a payé le jour même — `isDefault` posé à la main a produit
 * deux points par défaut, un état que le repository rend impossible.
 *
 * La seconde est pire parce qu'elle ne se voit pas : un corpus posé à côté des
 * handlers **n'éprouve rien**. Ici la société suit le vrai pipeline
 * d'onboarding — déclarée, renseignée, dotée de son adresse de facturation, PUIS
 * activée. Si la porte d'activation se durcit demain, ce seed échouera, et c'est
 * exactement le service qu'on lui demande.
 *
 * L'ordre n'est donc pas cosmétique : la porte exige identité légale, détenteur,
 * téléphone, n° de TVA et adresse de facturation. Activer d'abord ne marcherait
 * pas — et c'est la preuve que le chemin est le bon.
 *
 * La **lecture** reste directe : constater qu'une société existe déjà n'engage
 * aucune règle.
 */

/**
 * **Qui est ce client**, côté personne.
 *
 * L'`auth0Sub` compte : c'est lui qui relie le compte semé au jeton que le
 * navigateur présentera, donc ce qui décide si `GET /me` répond « Hugo » ou
 * « inconnu ». Sur un autre poste il diffère, d'où le paramètre.
 *
 * ⚠️ Il n'est PAS lu depuis l'environnement ici : ce module vit dans `src/`, où
 * l'accès direct à `process.env` est interdit — l'environnement se lit par
 * `AppConfig`, et fabriquer une entrée de config pour un seed serait un coût
 * sans contrepartie. C'est l'appelant en ligne de commande qui la lit et la
 * passe.
 */
export interface ClientIdentity {
  readonly auth0Sub: string;
  readonly email: string;
}

/** Le compte du poste de développement, à défaut d'autre indication. */
export const DEFAULT_IDENTITY: ClientIdentity = {
  auth0Sub: "auth0|6a6a2fb1a5c185cc18313e33",
  email: "hheynard@gmail.com",
};

const PHONE = "06 12 44 08 71";

/**
 * La société. **Sa raison sociale est la clé d'idempotence** : la référence
 * (`C-XXXXXX`) est générée par le domaine, donc inconnue avant la création.
 */
export const CLIENT_RAISON_SOCIALE = "SAS Les Tommeuses";

/** L'enseigne, telle qu'elle s'affiche partout où un écran nomme le client. */
export const CLIENT_ENSEIGNE = "La Folie Douce Val d'Isère";

/** Qui active, au journal. Un seed qui activerait anonymement mentirait sur l'auteur. */
const SEED_STAFF_SUB = "seed|dev";

/** Ce dont le semis a besoin : le bus pour écrire, la base pour constater. */
export interface ClientContext {
  readonly prisma: PrismaClient;
  readonly commands: CommandBus;
  /**
   * **L'instant du semis**, posé par l'appelant.
   *
   * 🔴 Il était lu au mur, ici, au fond de deux fonctions — et la porte
   * `clock-port` le refusait. Le remède n'est pas de déroger : c'est de le
   * faire DESCENDRE. Le service de rechargement le tient de son `Clock`, la
   * ligne de commande de son propre démarrage — et un seul instant date alors
   * tout le semis, au lieu d'un par appel.
   */
  readonly now: Date;
}

/** Ce que le seed a fait, pour que l'appelant puisse enchaîner. */
export interface SeededClient {
  readonly userId: string;
  readonly companyId: string;
  readonly reference: string;
}

export async function seedClient(
  context: ClientContext,
  identity: ClientIdentity = DEFAULT_IDENTITY,
): Promise<SeededClient> {
  const existing = await context.prisma.company.findFirst({
    where: { raisonSociale: CLIENT_RAISON_SOCIALE },
    select: {
      id: true,
      reference: true,
      memberships: { select: { userId: true }, take: 1 },
    },
  });
  if (existing) {
    // 🔴 **La société d'abord, et son propriétaire avec elle.**
    //
    // Ce chemin appelait `seedPerson` en premier, avec l'identité par défaut —
    // celle d'un poste précis. Sur une machine où le client avait été semé avec
    // un autre `auth0Sub` (l'option de la ligne de commande), le rechargement
    // créait donc une SECONDE personne, orpheline, et rendait son identifiant à
    // l'appelant. Les commandes seraient parties au nom de quelqu'un qui n'est
    // membre de rien.
    //
    // La société existante porte déjà son propriétaire : c'est lui qui compte,
    // pas celui qu'on aurait semé.
    const owner = existing.memberships[0]?.userId;
    if (owner === undefined) {
      throw new Error(
        `Société « ${CLIENT_RAISON_SOCIALE} » présente mais sans membre : état incohérent.`,
      );
    }
    console.log(`· Société « ${CLIENT_RAISON_SOCIALE} » déjà présente — inchangée.`);
    // Complétant, pas seulement idempotent — même discipline que le semis
    // comptable : un poste qui porte déjà la société mais pas son RIB le
    // reçoit. Passer son tour sur la seule existence de la société laisserait
    // les postes semés avant cette version définitivement incomplets.
    await seedBankAccount(context, existing.id, existing.reference);
    await completeDeliveryAddresses(context, owner, existing.id);
    return { userId: owner, companyId: existing.id, reference: existing.reference };
  }

  const userId = await seedPerson(context, identity);

  const companyId = await asCustomer(context.now, userId, () =>
    context.commands.execute<CreateCompanyCommand, string>(
      new CreateCompanyCommand(
        userId,
        CLIENT_RAISON_SOCIALE,
        CLIENT_ENSEIGNE,
        "SAS",
        // Un SIRET dont le préfixe EST un SIREN valide : `81245678900021`, semé
        // jusqu'au 2026-09-15, n'en portait pas, et la frappe d'un mandat
        // interentreprises exige le SIREN. Le SIREN est laissé vide : le
        // domaine le prend du SIRET, et c'est ce chemin qu'on sème.
        "81245678800023",
        "",
        "FR63812456788",
        randomUUID(),
      ),
    ),
  );
  console.log(`✓ Société « ${CLIENT_RAISON_SOCIALE} » déclarée.`);

  await seedAddresses(context, userId, companyId);
  await seedContact(context, userId, companyId);
  await seedTerms(context, companyId);
  await seedHabit(context, userId, companyId);

  // La référence est relue AVANT le RIB : la zone 14 du mandat la porte, et
  // elle est frappée par le domaine à la création — donc inconnue d'ici.
  const company = await context.prisma.company.findUniqueOrThrow({
    where: { id: companyId },
    select: { reference: true },
  });

  await seedBankAccount(context, companyId, company.reference);
  await activate(context, companyId);

  return { userId, companyId, reference: company.reference };
}

/**
 * **Le compte d'impersonation du poste**, quand il existe.
 *
 * 🔴 Le semis rattache tout à {@link DEFAULT_IDENTITY}, c'est-à-dire au compte
 * Auth0 du poste. Or le développement se fait souvent sous l'IMPERSONATION
 * (`AUTH_DEV_IMPERSONATE`), qui est un AUTRE utilisateur : il ne voyait donc
 * aucune des sociétés semées, et son sélecteur d'espace restait vide ou
 * n'affichait que ce qu'il avait créé lui-même à la main (constaté le
 * 2026-09-17).
 *
 * Repéré par son ADRESSE et non par son sujet : `src/` n'a pas le droit de lire
 * `process.env`, et faire descendre la valeur jusqu'ici demanderait d'élargir le
 * contexte du semis et ses deux orchestrations — beaucoup de mécanique pour un
 * confort de poste.
 */
const IMPERSONATED_EMAIL = "test-ocp@test.com";

/** La seconde société du poste — celle dont le dossier n'est pas fini. */
export const PENDING_RAISON_SOCIALE = "SARL Le Refuge des Marmottes";

/** Son enseigne, telle qu'un écran la nomme. */
export const PENDING_ENSEIGNE = "Le Refuge";

/**
 * **Un second espace PRO, laissé « en cours »** (Hugo, 2026-09-17).
 *
 * ## Ce qu'il sert
 *
 * Le poste ne portait que deux espaces : le perso, et une société **active**.
 * Tout ce qui distingue un dossier en cours de constitution — la bascule
 * d'espace à trois entrées, les écrans qui refusent une commande tant que la
 * société n'est pas activée, la phrase qui dit ce qu'il manque — n'était donc
 * jamais visible sans fabriquer la situation à la main.
 *
 * ## Pourquoi elle n'a NI adresse, NI terme, NI activation
 *
 * Parce que c'est précisément ce qui la rend « en cours ». `Company.declare`
 * l'autorise : forme juridique et SIRET sont facultatifs à l'ouverture — « le
 * compte se crée souvent chez le client, qui n'a pas ses papiers sous la main »
 * — et l'activation les exige. Une société semée complète puis laissée
 * `pending` mentirait sur la raison de son état.
 *
 * ⚠️ **Le semis des COMMANDES ne la voit pas**, et c'est voulu : `resolveTarget`
 * cherche `CLIENT_RAISON_SOCIALE`, donc l'historique reste porté par la société
 * active. Une société sans adresse ni terme ne pourrait pas passer commande.
 *
 * Idempotente par sa raison sociale, comme sa voisine : la référence est frappée
 * par le domaine, donc inconnue avant la création.
 */
export async function seedPendingCompany(
  context: ClientContext,
  ownerUserId: string,
): Promise<string> {
  const existing = await context.prisma.company.findFirst({
    where: { raisonSociale: PENDING_RAISON_SOCIALE },
    select: { id: true },
  });
  if (existing) {
    console.log(`· Société « ${PENDING_ENSEIGNE} » déjà présente — inchangée (en cours).`);
    return existing.id;
  }
  const companyId = await asCustomer(context.now, ownerUserId, () =>
    context.commands.execute<CreateCompanyCommand, string>(
      new CreateCompanyCommand(
        ownerUserId,
        PENDING_RAISON_SOCIALE,
        PENDING_ENSEIGNE,
        // Volontairement SANS forme juridique, SIRET ni TVA : c'est ce qui
        // manque qui fait le dossier en cours, et ce sont exactement les champs
        // que l'activation réclamera.
        "",
        "",
        "",
        "",
        randomUUID(),
      ),
    ),
  );
  console.log(`✓ Société « ${PENDING_ENSEIGNE} » déclarée — laissée EN COURS (non activée).`);
  return companyId;
}

/**
 * **Donne au compte d'impersonation l'accès aux sociétés du poste.**
 *
 * ## Le problème qu'il ferme
 *
 * On développe sous impersonation, donc sous un utilisateur qui n'est membre de
 * rien : le sélecteur d'espace ne proposait que ce qu'il avait créé lui-même, et
 * jamais la société semée. Les trois espaces qu'on veut voir — le perso, un pro
 * ACTIF, un pro EN COURS — n'étaient jamais réunis sur un même compte.
 *
 * ## Pourquoi une écriture directe, et pas `InviteCompanyMemberCommand`
 *
 * Parce que cette commande ouvre un **accès** : elle passe par
 * `AccountAccessGranter`, donc par Auth0 et par un courriel — et son handler dit
 * qu'un échec du fournisseur d'identité **remonte**. Sur un poste sans Auth0
 * joignable, elle ferait échouer tout le semis. C'est la même entorse, et la
 * même raison, que la création directe de la personne quelques lignes plus bas :
 * « fabriquer un faux jeton serait un contournement plus lourd que la ligne
 * qu'il évite ».
 *
 * ## Le rôle
 *
 * `admin`, jamais `owner` : le détenteur n'est pas attribué, il est constaté —
 * c'est celui dont l'adresse a ouvert le compte, et le dépôt refuse un second
 * détenteur. `AssignableRole` l'exclut d'ailleurs par construction.
 *
 * ⚠️ **Sans effet sur un poste qui n'a pas ce compte** — mais il le DIT plutôt
 * que de s'arrêter en silence. Idempotent par ailleurs :
 * `@@unique([userId, companyId])` garantit qu'un rattachement existant n'est ni
 * dupliqué ni réécrit.
 */
export async function seedImpersonatedAccess(
  { prisma }: ClientContext,
  companyIds: readonly string[],
): Promise<void> {
  const impersonated = await prisma.user.findFirst({
    where: { email: IMPERSONATED_EMAIL },
    select: { id: true },
  });
  if (impersonated === null) {
    // 🔴 **Il le DIT, depuis le 2026-09-21.** Ce retour était muet, et son
    // silence coûtait la chose même que la fonction existe pour donner : le
    // compte se crée par l'écran d'inscription de développement, donc souvent
    // APRÈS un semis. Ce jour-là, rien ne l'a rattaché et rien ne l'a signalé —
    // on cherche ensuite pourquoi le sélecteur d'espace n'a que deux entrées, et
    // la réponse est dans un `return` sans mot.
    console.log(
      `· ${IMPERSONATED_EMAIL} n'existe pas encore — aucun accès donné. Créez le compte, puis rejouez ce semis.`,
    );
    return;
  }
  for (const companyId of companyIds) {
    const existing = await prisma.membership.findUnique({
      where: { userId_companyId: { userId: impersonated.id, companyId } },
      select: { id: true },
    });
    if (existing !== null) {
      continue;
    }
    await prisma.membership.create({
      data: { userId: impersonated.id, companyId, role: CustomerRole.admin },
    });
  }
  console.log(`✓ Accès donné à ${IMPERSONATED_EMAIL} sur ${String(companyIds.length)} société(s).`);
}

/**
 * La personne, et son profil.
 *
 * ⚠️ **La création de l'utilisateur reste directe**, et c'est la seule entorse.
 * Le chemin réel est le provisionnement au vol par le résolveur de principal,
 * qui exige un jeton vérifié — donc Auth0. Fabriquer un faux jeton pour semer
 * une personne serait un contournement plus lourd que la ligne qu'il évite. Le
 * PROFIL, lui, passe par sa commande : c'est là que vivent les règles.
 */
async function seedPerson(
  { prisma, commands, now }: ClientContext,
  identity: ClientIdentity,
): Promise<string> {
  const existing = await prisma.user.findUnique({ where: { auth0Sub: identity.auth0Sub } });
  const userId =
    existing?.id ??
    (
      await prisma.user.create({
        data: { auth0Sub: identity.auth0Sub, email: identity.email, status: UserStatus.active },
        select: { id: true },
      })
    ).id;
  await asCustomer(now, userId, () =>
    commands.execute<UpdateMyProfileCommand, void>(
      new UpdateMyProfileCommand(
        userId,
        identity.auth0Sub,
        "Hugo",
        "Heynard",
        identity.email,
        PHONE,
      ),
    ),
  );
  console.log(existing ? "· Personne déjà présente — profil reposé." : "✓ Personne semée.");
  return userId;
}

/**
 * Le carnet : une facturation, deux livraisons.
 *
 * La facturation d'ABORD, parce que la porte d'activation l'exige. Les codes
 * postaux sont ceux des zones semées par `station.seed.ts`, et les **deux
 * livraisons ne sont pas dans la même zone** — c'est le seul moyen de voir à
 * l'écran que le tarif suit l'adresse et non le panier.
 */
async function seedAddresses(
  { commands, now }: ClientContext,
  userId: string,
  companyId: string,
): Promise<void> {
  await asCustomer(now, userId, async () => {
    await commands.execute<SaveBillingAddressCommand, void>(
      new SaveBillingAddressCommand(userId, companyId, {
        label: "Siège",
        ligne1: "1145 route de la Balme",
        ligne2: "",
        codePostal: "73150",
        ville: "Val d'Isère",
        pays: "France",
      }),
    );
    for (const address of DELIVERIES) {
      await commands.execute<AddDeliveryAddressCommand, string>(
        new AddDeliveryAddressCommand(userId, companyId, address, randomUUID()),
      );
    }
  });
  console.log("✓ Carnet d'adresses semé (1 facturation, 2 livraisons, 2 zones).");
}

/**
 * **Le carnet, remis à l'état semé** quand la société existe déjà.
 *
 * La coupe épargne le client de référence, donc son carnet vivait tel qu'il
 * avait été semé la première fois. Un poste semé avant les points GPS du
 * scénario (2026-09-29) gardait La Daille et Le Chalet SANS point — et Le
 * Chalet à Tignes —, et aucun rechargement ne les corrigeait : le calculateur
 * les disait « non situées ». Chaque adresse semée est retrouvée par son
 * libellé et REMPLACÉE par le vrai geste ; une adresse absente est ajoutée.
 */
async function completeDeliveryAddresses(
  { commands, now, prisma }: ClientContext,
  userId: string,
  companyId: string,
): Promise<void> {
  const current = await prisma.address.findMany({
    where: { companyId, kind: "delivery", archivedAt: null },
    select: { id: true, label: true },
  });
  await asCustomer(now, userId, async () => {
    for (const address of DELIVERIES) {
      const found = current.find((row) => row.label === address.label);
      await (found === undefined
        ? commands.execute(new AddDeliveryAddressCommand(userId, companyId, address, randomUUID()))
        : commands.execute(new UpdateDeliveryAddressCommand(userId, companyId, found.id, address)));
    }
  });
}

/** Les deux livraisons. La première est le défaut — le repository le tient. */
const DELIVERIES = [
  {
    label: "La Folie Douce",
    ligne1: "Sommet du téléphérique de La Daille",
    ligne2: "",
    codePostal: "73150",
    ville: "Val d'Isère",
    pays: "France",
    isDefault: true,
    specs: {
      note: "Livraison par la piste de service, avant l'ouverture des remontées.",
      // 🔴 Le créneau était `null` sur les DEUX adresses semées, donc aucune
      // commande de développement n'en portait — et le bon de commande, qui
      // affiche la fenêtre convenue, n'avait rien à montrer. Le chemin serveur
      // fonctionnait (`defaultsFor` lit le carnet) ; c'est la donnée qui manquait.
      //
      // Celui-ci s'accorde avec la note : avant l'ouverture des remontées.
      // La démo est en échéance (Hugo, 2026-10-04) : l'ancien créneau unique
      // reste vide, l'échéance préférée porte la contrainte.
      slotList: { mode: "everyday" as const, slots: [] },
      deadlines: { mode: "everyday" as const, times: ["07:30"] },
      deliveryContact: null,
      // Les points du scénario : Val d'Isère, Bourg-Saint-Maurice, Arc 1800, La
      // Rosière (Hugo, 2026-09-29), relus sur Nominatim le même jour. Sans
      // eux, le calculateur n'a rien à situer en dev sans géocodeur.
      gps: { lat: 45.4602, lng: 6.9649 },
      signatureRequired: null,
    },
  },
  {
    label: "Le Chalet",
    ligne1: "Route de la Rosière",
    ligne2: "",
    codePostal: "73700",
    ville: "Montvalezan",
    pays: "France",
    isDefault: false,
    specs: {
      note: "",
      // Une fenêtre DIFFÉRENTE de l'autre adresse, et plus tardive : deux sites
      // d'une même maison n'ont pas les mêmes contraintes, et un jeu de données
      // qui les alignerait ne montrerait jamais que la fenêtre suit l'adresse.
      // La démo est en échéance (Hugo, 2026-10-04) : l'ancien créneau unique
      // reste vide, l'échéance préférée porte la contrainte.
      slotList: { mode: "everyday" as const, slots: [] },
      deadlines: { mode: "everyday" as const, times: ["09:00"] },
      deliveryContact: null,
      // La Rosière : la station la plus au nord du scénario (Hugo, 2026-09-29).
      gps: { lat: 45.6286, lng: 6.8478 },
      signatureRequired: null,
    },
  },
];

/**
 * Un interlocuteur **additionnel**, sans espace utilisateur.
 *
 * Il exerce la distinction que l'écran des contacts porte et que rien d'autre ne
 * montre : un contact n'est pas un utilisateur. Le cabinet comptable reçoit les
 * factures sans jamais ouvrir l'application.
 */
async function seedContact(
  { commands, now }: ClientContext,
  userId: string,
  companyId: string,
): Promise<void> {
  await asCustomer(now, userId, () =>
    commands.execute<AddCompanyContactCommand, string>(
      new AddCompanyContactCommand(
        userId,
        companyId,
        {
          firstName: "Cabinet",
          lastName: "Ferrand",
          fonction: "Comptabilité",
          email: "compta@cabinet-ferrand.fr",
          phone: "",
        },
        "billing",
        randomUUID(),
      ),
    ),
  );
  console.log("✓ Contact additionnel semé.");
}

/**
 * Le terme de règlement **convenu**, et non demandé.
 *
 * C'est ce qui distingue une facture de fin de mois d'un paiement par carte, et
 * les deux écrans diffèrent. Acte staff : le client ne s'accorde pas un délai.
 */
async function seedTerms({ commands, now }: ClientContext, companyId: string): Promise<void> {
  await asStaff(now, () =>
    commands.execute<GrantTermsCommand, void>(
      new GrantTermsCommand(companyId, [DeferredTerm.monthly], SEED_STAFF_SUB, "sepa_debit"),
    ),
  );
  console.log("✓ Terme de règlement accordé (mensuel).");
}

/**
 * **Comment cette société est servie d'habitude** — le point de départ de ses
 * commandes, jamais une contrainte.
 *
 * Posé après les adresses parce qu'il les DÉSIGNE.
 */
async function seedHabit(
  { prisma, commands, now }: ClientContext,
  userId: string,
  companyId: string,
): Promise<void> {
  const delivery = await prisma.address.findFirst({
    where: { companyId, kind: "delivery", isDefault: true },
    select: { id: true },
  });
  const labo = await prisma.site.findFirst({
    where: { archivedAt: null, pickup: true },
    // Le premier point semé — le Labo (il n'y a plus de « site par défaut »,
    // 2026-10-15).
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (delivery === null) {
    return;
  }
  await asCustomer(now, userId, () =>
    commands.execute<PreferFulfillmentCommand, void>(
      new PreferFulfillmentCommand(userId, companyId, {
        method: "delivery",
        deliveryAddressId: delivery.id,
        pickupAddressId: labo?.id ?? null,
        // Le socle de la société : « on ne demande pas de signature ici ». Une
        // adresse peut y déroger, et c'est de cet écart-là que la commande parle.
        signatureRequired: false,
      }),
    ),
  );
  console.log("✓ Habitude d'acheminement semée (livraison).");
}

/**
 * **L'activation, en dernier** — et c'est le point du module.
 *
 * La porte exige identité légale, détenteur, téléphone, n° de TVA et adresse de
 * facturation. Ce seed les a tous posés avant d'arriver ici ; s'il en oubliait
 * un, il échouerait, et le message dirait lequel. Un `status: "active"` écrit à
 * la main n'aurait rien vérifié.
 */
async function activate({ commands, now }: ClientContext, companyId: string): Promise<void> {
  await asStaff(now, () =>
    commands.execute<ActivateCompanyByStaffCommand, void>(
      new ActivateCompanyByStaffCommand(companyId, SEED_STAFF_SUB),
    ),
  );
  console.log("✓ Société activée (par la porte, pas par un statut posé à la main).");
}

/** Le contexte de requête d'un client : sans lui, aucun handler ne sait qui agit. */
function asCustomer<T>(now: Date, userId: string, run: () => Promise<T>): Promise<T> {
  return runWithRequestContext(
    { now, traceId: newTraceId(), actor: { type: "customer", id: userId } },
    run,
  );
}

/** Le contexte d'un geste staff — activation, terme convenu. */
function asStaff<T>(now: Date, run: () => Promise<T>): Promise<T> {
  return runWithRequestContext(
    { now, traceId: newTraceId(), actor: { type: "staff", id: SEED_STAFF_SUB } },
    run,
  );
}

/**
 * ⚠️ **IBAN de remplissage — celui du DÉBITEUR, pas le nôtre.**
 *
 * Sa clé mod-97 est valide, donc `Iban.create` l'accepte. Son code banque et
 * son code guichet sont `00000` : **aucun établissement réel ne les porte**, ce
 * qui le rend reconnaissable comme factice à qui sait lire un RIB.
 *
 * 🔴 Il ne ressemble délibérément pas à l'IBAN créancier du semis comptable.
 * Les deux vont s'imprimer sur le même mandat, aux zones 5-6 et au bloc
 * créancier : deux valeurs qu'on pourrait confondre sur un document de
 * développement feraient exactement l'erreur qu'un mandat ne pardonne pas.
 */
const SEEDED_DEBTOR_IBAN = "FR1100000000000123456789000";

/**
 * ⚠️ **BIC de remplissage.** `BANQ` n'est l'identifiant d'aucune banque : il
 * passe la forme ISO 9362 sans emprunter le code de personne.
 */
const SEEDED_DEBTOR_BIC = "BANQFRPPXXX";

/**
 * Le RIB du client — ce sans quoi aucun mandat ne peut être prérempli.
 *
 * ## Pourquoi un IBAN de DÉBITEUR se sème, alors que le commentaire voisin
 * disait le contraire
 *
 * `accounting.seed.ts` affirmait qu'un IBAN de débiteur « ne se sèmerait pas
 * ainsi : il ne se stocke pas en clair ». La prémisse a changé le 2026-09-12 :
 * il se stocke, **scellé** (AES-256-GCM), et c'est précisément ce chemin qu'on
 * veut exercer sur un poste de développement. Passer par la commande fait
 * travailler le coffre pour de vrai — le scellement à l'écriture, l'ouverture à
 * la relecture — au lieu de le laisser inéprouvé jusqu'à la production.
 *
 * ## Le titulaire n'est PAS l'enseigne, et c'est le sujet
 *
 * La banque connaît « SAS Les Tommeuses », pas « La Folie Douce Val d'Isère ».
 * Un semis qui les ferait coïncider rendrait invisible la divergence que le
 * modèle existe pour porter — et c'est ce nom-là que le débiteur lira sur le
 * papier qu'il signe.
 *
 * ## Reposé seulement s'il manque
 *
 * Comme le compte créancier : ne pas écraser un RIB saisi à la main sur le
 * poste, qu'on est peut-être en train de regarder.
 */
async function seedBankAccount(
  { prisma, commands }: ClientContext,
  companyId: string,
  reference: string,
): Promise<void> {
  const existing = await prisma.companyBankAccount.findUnique({
    where: { companyId },
    select: { ibanLast4: true },
  });
  if (existing) {
    console.log(`· RIB client déjà posé (••••${existing.ibanLast4}) — inchangé.`);
    return;
  }

  await commands.execute(
    new SetCompanyBankAccountCommand(companyId, {
      iban: SEEDED_DEBTOR_IBAN,
      bic: SEEDED_DEBTOR_BIC,
      // La raison sociale, pas l'enseigne : c'est ce que la banque connaît.
      holder: CLIENT_RAISON_SOCIALE,
      line1: "1145 route de la Balme",
      line2: "",
      postalCode: "73150",
      city: "Val d'Isère",
      countryCode: "FR",
    }),
  );
  console.log("✓ RIB client posé — scellé en base, factice, jamais un vrai compte.");

  // Les zones FACULTATIVES du mandat, par leur propre commande. Semées remplies
  // à dessein : ce sont les seules du document dont on ne voit qu'à l'impression
  // si elles tiennent sur leur ligne pointillée, et un poste où elles seraient
  // vides ne montrerait jamais le cas qui déborde.
  //
  // La référence société en zone 14, parce que c'est exactement ce qu'elle sert
  // à faire : rapprocher une ligne de relevé bancaire d'un dossier chez nous.
  await commands.execute(
    new SetMandateOptionsCommand(companyId, {
      debtorReference: reference,
      contractNumber: "",
    }),
  );
  console.log("✓ Zones facultatives du mandat posées.");
}
