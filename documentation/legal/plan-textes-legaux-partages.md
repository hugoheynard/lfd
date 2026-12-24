# Plan — les textes légaux, partagés par toutes les applications

**État** (2026-12-24) : L0 en production ; L1 et L2 bâtis sur `feat/folie-event-seating`, pas en production, avec les
propositions du tableau ci-dessous comme réponses. Ce qui est bâti se lit dans
[`les-textes-legaux.md`](les-textes-legaux.md). **Reste L3.** Les textes eux-mêmes sont à écrire et à relire par un juriste.

## 1. En simple

La Folie Coffee fait accepter ses CGV au panier et note sur la commande la version acceptée. Folie Events ne
demande rien : ni CGV, ni CGU, ni politique de confidentialité sur le site des billets. On garde le principe de La
Folie Coffee, et on en fait **un moteur commun** : écrire un texte, publier une version, faire cocher, retrouver ce
qui a été accepté.

**Un défaut à corriger au passage.** Une commande de La Folie Coffee garde le **numéro** de la version acceptée, mais
chaque correction du texte **remplace** la précédente (`platform_content`, une ligne par texte). On sait donc que le
client a accepté la révision 12, sans pouvoir relire la révision 12. Le PDF de référence, lui, est bien conservé.

```mermaid
flowchart LR
  E["Écran Légal de chaque espace"] --> D["Brouillon"]
  D -->|Publier| V["Version publiée, gravée"]
  V --> S["Page publique"]
  V --> C["Case à cocher au panier"]
  C --> O["Commande ou achat de billets :<br/>version acceptée"]
```

**Ce qui change pour l'équipe** : une entrée « Légal » dans l'espace Folie Events, qui ne montre que ses textes, avec
un brouillon et un bouton Publier. Celle de La Folie Coffee ne bouge pas : elle prendra le même écran au lot L3.

**Ce qui change pour l'acheteur de billets** : avant de payer, il coche « J'accepte les conditions générales de
vente », avec le lien. Si elles changent pendant qu'il achète, on lui demande de relire.

### À trancher

| #   | Question                                                                  | Proposition                                                                                                     |
| --- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | Une CGV par société qui vend, ou une seule pour Folie Events ?            | **Une par société** : le vendeur n'est pas le même                                                              |
| 2   | Qui écrit les CGU et la confidentialité, communes à tout le site ?        | Une personne qui a le droit « Légal » **et gère toutes les sociétés** qui vendent sur le site                   |
| 3   | Une inscription gratuite demande-t-elle la case ?                         | **Oui, les CGU** : pas de vente, mais un billet, un nom et une porte                                            |
| 4   | Et celui à qui on **offre** un billet, déjà dans son e-mail ?             | **Rien à cocher** : son billet marche sans passer par le site. L'e-mail renvoie aux CGU, sans valoir une preuve |
| 5   | Sans CGV publiée, la société peut-elle vendre ?                           | **Non** pour publier ou rendre payant ; les événements déjà en ligne sont réglés avant (L2)                     |
| 6   | Déménage-t-on aussi les textes de La Folie Coffee dans le moteur commun ? | **Plus tard** (L3) : ils sont en service, et le défaut se corrige sans ça                                       |

---

## 2. La technique

### 2.1 Le bloc

`src/legal-texts/`, schéma `legal_texts`, sans clé étrangère vers un autre bloc. Il n'importe que `staff`
(l'autorisation) et `platform`. Les applications l'atteignent par `legal-texts/channels/` : `lafoliecoffee` (au lot L3) et
`folie-event`. Il ne connaît d'elles qu'un **détenteur** opaque : `(application, holder_id)`, où `holder_id` est la
société pour Folie Events, et vaut `null` pour un texte de toute l'application.

- `document` : le détenteur, la nature (`sales_terms`, `terms_of_use`, `privacy`, `legal_notice`…), l'audience s'il y
  en a une, le brouillon, sa version d'écriture. Agrégat : on ne publie ni un texte vide, ni un texte identique à la
  version en vigueur.
- `published_version` : le document, son numéro, le contenu entier dans ses langues, son empreinte SHA-256, qui a
  publié et quand, le PDF éventuel. **Un déclencheur refuse tout `UPDATE` et tout `DELETE`.**

### 2.2 La preuve reste chez celui qui vend

Le bloc ne tient pas de registre des acceptations : la commande ou l'achat garde l'**identifiant de la version** et
l'instant de l'acceptation, comme un prix figé. Une table commune ferait dépendre la preuve d'une vente de deux
écritures dans deux blocs. La version étant gravée, l'identifiant suffit à relire le texte accepté.

### 2.3 Folie Events

**Payer.** `PUT /folie-event/public/selections/:id/terms` reçoit la version lue, juste avant « payer ».

- La commande naît **avant** le paiement et survit à un refus du prestataire (`purchase-payment-start.ts`). La
  confrontation à la version en vigueur tient donc **tant qu'aucun paiement n'est rattaché** ; une reprise réécrit la
  version et l'instant. Paiement rattaché : on ne confronte plus.
- L'écran de la carte rappelle `/pay` à chaque rechargement, sans corps. L'acceptation se garde donc **au serveur, sur la
  sélection** : un appel sans version reprend celle-là, et ne se refuse (400) que s'il n'y en a aucune. Dépassée : 409,
  et l'écran revient à la case.
- Version d'une autre société, ou d'un autre texte : refus.

**Les autres chemins**, chacun avec sa route et sa preuve sur sa propre ligne (`…_terms_version_id`,
`…_accepted_at`, nullables : l'existant n'en a pas, on n'en invente pas) :

| Chemin                               | Ce qui est accepté | Où                                                                                    |
| ------------------------------------ | ------------------ | ------------------------------------------------------------------------------------- |
| Achat, et achat d'un billet revendu  | CGV du vendeur     | `purchase`                                                                            |
| Inscription gratuite                 | CGU                | `registration` ; contrôlée **après** la recherche d'un rejeu, jamais dans l'empreinte |
| Invitation acceptée                  | CGU                | la ligne de l'invitation                                                              |
| Transfert accepté                    | CGU                | `ticket_transfer` ; il n'y a pas de paiement                                          |
| Mise en revente (des frais retenus)  | CGU                | `resale_listing`                                                                      |
| Billet offert, QR déjà dans l'e-mail | rien               | question 4                                                                            |

**Les conditions propres à l'événement** (« non annulable », l'âge) se lisent sur la page de l'événement, pas à
l'écran d'achat, et sur la fiche vivante. L2 les **montre à l'écran de paiement**, confronte leur empreinte comme les
CGV, et en garde la copie sur l'achat.

**Publier.** Le refus « pas de CGV » vaut dans `missingToPublish` **et** dans `missingToStayOnline` : un événement
gratuit déjà en ligne peut devenir payant. Pour ce qui est en ligne au déploiement, l'ordre est : L1, publier les CGV de
chaque société, vérifier qu'il n'en manque aucune, puis L2.

L'e-mail des billets porte un lien vers la version acceptée, pas vers la page du jour.

### 2.4 Les droits et le mur entre sociétés

Une ressource neuve `folie_event_legal` (lire, écrire), à accorder à l'écran ; aucune migration ne la donne à un
rôle. `legal-texts` ne connaît pas les sociétés que gère une personne : **les routes d'écriture de Folie Events vivent dans
`folie-event`**, qui vérifie le périmètre puis demande au bloc. Le bloc n'expose aucune route d'écriture à lui.

## 3. Les lots

Il n'y a qu'une API et qu'un back-office : **chaque lot redéploie aussi La Folie Coffee**, même quand il n'y change rien.

| Lot    | Contenu                                                                                                                                                                                         | Change La Folie Coffee ?  |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| **L0** | Corriger le défaut : une table qui garde chaque révision de `platform_content`, remplie par un **déclencheur** en base, qui refuse aussi sa réécriture ; une ligne pour chaque texte en vigueur | Oui, sans rien de visible |
| **L1** | Le bloc, ses deux tables, l'écran « Légal » de Folie Events, les pages publiques du site                                                                                                        | Non                       |
| **L2** | La case sur les chemins du § 2.3, la version gardée, les conditions de l'événement au paiement, le refus de vendre sans CGV                                                                     | Non                       |
| **L3** | Déménager les textes de La Folie Coffee, en trois déploiements. Ses commandes **et ses paniers récurrents** (`recurring`) gardent leurs références et doivent rester lisibles                   | Oui, à décider alors      |

Un déclencheur, et pas une écriture de l'API : la migration joue avant la nouvelle version de l'API, et une correction
faite entre les deux serait perdue. Les révisions déjà remplacées ne se retrouvent que dans les sauvegardes de la base,
gardées peu de temps (`../ops/plan-sauvegardes-de-la-base.md`).

L0 est indépendant et peut partir seul : chaque correction faite avant lui efface une version que des commandes
citent.

## 4. Les tests

Une version publiée refuse sa réécriture, en base. Deux publications simultanées donnent deux numéros. Payer sans la
case, avec une version dépassée, avec celle d'une autre société : trois refus. Née sous une version et payée après la
suivante, une commande porte la seconde. Recharger l'écran de la carte ne redemande rien. Un rejeu d'inscription n'est
jamais refusé. Une correction après l'achat laisse lire le texte accepté. Pour L0 : corriger un paragraphe garde la révision d'avant, et une panne entre
les deux écritures n'en garde aucune.
