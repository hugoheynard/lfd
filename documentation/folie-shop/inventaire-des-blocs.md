# Folie Shop — ce qu'on peut reprendre

> 🔎 **Inventaire, 2026-12-12. Rien n'est décidé ni bâti.** Question de Hugo :
> « si je décide de faire un Folie Shop textile, est-ce que j'ai beaucoup de
> pièces que je peux reprendre ? ». Chaque ligne vient d'une lecture du code ce
> jour-là (taille des blocs, mots propres à La Folie Coffee, canaux déclarés,
> schéma Prisma). Ce n'est pas un plan : il dit ce qui existe, pas comment
> bâtir. La suite : [`plan-catalogue.md`](plan-catalogue.md).

## 1. En deux mots

**Oui, une bonne moitié, et surtout la moitié difficile** : encaisser,
facturer en Factur-X, envoyer des e-mails, gérer l'équipe et ses droits,
garder les images, surveiller la production. Ces blocs ne savent pas ce qu'on
vend. Ce qui manque est ce que la boulangerie n'a jamais eu besoin de faire :
**tenir un stock et expédier par transporteur**.

```mermaid
flowchart TB
  subgraph R["Repris tels quels"]
    P["Encaissement<br/>payment"]
    I["Facture<br/>invoicing"]
    L["Société<br/>legal-entities"]
    M["E-mails<br/>mail"]
    S["Équipe et droits<br/>staff"]
    ME["Médiathèque<br/>media"]
    O["Ops, passerelle<br/>platform"]
  end
  subgraph A["À adapter"]
    PIM["Référentiel produit<br/>pim"]
    C["Panier<br/>shop-cart"]
    F["Boutique et back-office<br/>fronts, b2b-ui"]
  end
  subgraph N["À écrire"]
    ST["Stock"]
    EX["Expédition par transporteur"]
    CO["Commande textile<br/>chiffrage, retours"]
    CL["Comptes clients textile"]
  end
  CO --> P
  CO --> I
  CO --> M
  CO --> ST
  CO --> EX
  CO --> C
  PIM --> CO
```

| Verdict           | Ce que ça veut dire                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| ✅ **Repris**     | Il se branche tel quel. Il faut seulement déclarer la nouvelle application là où le bloc tient un registre. |
| 🟡 **Adapté**     | Le mécanisme sert, mais une partie est taillée pour l'alimentaire ou pour la journée de production.         |
| ❌ **Pas repris** | Il est organisé par jour de fabrication ou par tournée locale, et n'a pas de sens pour du textile.          |
| ✳️ **À écrire**   | Rien n'existe aujourd'hui.                                                                                  |

## 2. Bloc par bloc

Les blocs sont ceux de `apps/lfd-api/src/` (CLAUDE.md, § 3). « Fichiers »
compte les `.ts` hors tests, le 2026-12-12.

### ✅ Repris

| Bloc                                          | Fichiers  | Ce qui le rattache à La Folie Coffee                                                                                                                                                                                                                                                                                                    | Ce qu'il faut pour le textile                                                                                                                                          |
| --------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `payment` — encaissement                      | 172       | Il ne connaît qu'un sujet opaque (`subject_type`, `subject_id`) et déclare `payment/channels/subjects/`, que chaque application implémente. Les liens de paiement viennent d'une « origine » d'un registre (`configured-pay-link-origins.ts`, `lafoliecoffee` aujourd'hui). Les comptes s'appellent `lfc-stripe`, `lfc-caisse-epargne`. | Un `subject_type` pour la commande textile et son implémenteur ; une origine au registre ; un compte de carte si le textile encaisse sur un autre compte Stripe.       |
| `invoicing` — facture                         | 185       | Une suite de numéros par société émettrice, quelle que soit l'application. Chaque pièce porte son application (`issuing_application`), mais le CHECK de la base n'admet que `lafoliecoffee` (migration `20261210150000_l_application_emettrice`).                                                                                       | Ajouter l'application au CHECK, par une migration ; une classe côté textile qui demande ses factures par `invoicing/channels/requests/`, comme `OrderInvoiceRequests`. |
| `legal-entities` — la société                 | 69        | Ses écrans sont gardés par le droit `b2b_accounting`, un nom hérité.                                                                                                                                                                                                                                                                    | Rien, si le textile vend par la même société. Une autre société se déclare à l'écran.                                                                                  |
| `mail` — e-mails                              | 507       | Le moteur (envoi, suivi, rebonds, désinscription, éditeur par blocs) ne sait rien du métier. Mais **les modèles vivent dans le bloc** (`mail/templates/`, environ 66 e-mails « customer.* » et « staff.* », ceux des commandes de La Folie Coffee), et la marque des e-mails est une seule (`mailBrandingOf`).                          | Des modèles propres au textile, rangés à côté ; une marque par application si le textile n'a pas le même logo.                                                         |
| `staff` — équipe, droits, invitations, cloche | 124       | Les noms de droits portent leur histoire (`b2b_*`, `lfc_*`).                                                                                                                                                                                                                                                                            | Des ressources de droits pour le textile, ajoutées par migration, puis accordées à l'écran (CLAUDE.md, § 3).                                                           |
| `media` — médiathèque                         | 80        | Aucun : il déclare `media/channels/carriers/` (« qui affiche cette image ? »), que chaque porteur implémente.                                                                                                                                                                                                                           | Implémenter ce canal pour les fiches textile.                                                                                                                          |
| `ops` et `platform`                           | 94 et 674 | `ops` nomme la base et les fronts « b2b » dans sa topologie. `platform` porte quelques briques nées du métier : un seul logo de marque (`BrandLogoSource`), les versions par journée (`day-versions`), le stockage des documents de production.                                                                                         | Ajouter les fronts et sondes du textile à la topologie ; un logo par marque.                                                                                           |
| Passerelle, déploiement                       | —         | Une passerelle unique devant les backends.                                                                                                                                                                                                                                                                                              | Une route de plus si le textile a son domaine.                                                                                                                         |

### 🟡 Adapté

| Bloc                             | Fichiers | Ce qui sert                                                                                                                                                            | Ce qui est taillé pour l'alimentaire                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pim` — référentiel produit      | 516      | Fiches, **déclinaisons** (`ProductVariant` porte déjà `options` et `attributes` en JSON, un prix, un poids), catégories, médias, révisions, publication, TVA, journal. | La fiche réglementaire alimentaire : allergènes, ingrédients, nutrition, appellations (`regulatory-sheet.prisma`) ; un seul canal de diffusion, celui du commerce (`B2bChannelBinding`, `pim/channels/b2b-platform/`) ; les limites de commande par produit (`OrderTimeLimit`). Le textile demande des tailles et couleurs, une composition et un entretien, et un canal à lui. |
| `shop-cart` — panier             | 15       | Il garde le panier en cours, sans clé étrangère ni calcul de prix : le chiffrage reste à l'application (`shop-cart/channels/commerce/`).                               | Rien de lié au métier. Le textile écrit son chiffrage et l'implémente.                                                                                                                                                                                                                                                                                                          |
| `recurring` — paniers récurrents | 115      | Le gabarit et ses échéances.                                                                                                                                           | Organisé par jour servi et par créneau de retrait ou de livraison. Probablement sans objet pour du textile.                                                                                                                                                                                                                                                                     |
| `events` — événements            | 39       | Transverse par conception : chaque événement nomme ses applications.                                                                                                   | Branché sur le fournil (`production/channels/events/`).                                                                                                                                                                                                                                                                                                                         |

### ❌ Pas repris

| Bloc                      | Fichiers | Pourquoi                                                                                                                                            |
| ------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `production` — le fournil | 652      | Tout est rangé par journée de fabrication (`serviceDay` revient plus de 1 500 fois).                                                                |
| `packing` — colisage      | 199      | La liste à coliser vient du fournil, journée par journée. Un colisage d'expédition (préparer, emballer, étiqueter un colis) serait un autre métier. |
| `delivery` — livraison    | 796      | Des tournées locales calculées sur un graphe routier, avec bacs et livreurs. Le textile part par transporteur.                                      |
| `handover` — le retrait   | 95       | La remise au comptoir ou à la porte, par commande. Ne servirait que si le textile se retire en boutique.                                            |

### ✳️ À écrire

- **Le stock** : il n'existe aujourd'hui qu'une vitrine du jour. Le textile
  vend sur un stock par déclinaison, avec réception, réservation au panier et
  inventaire.
- **L'expédition** : choix du transporteur (Colissimo, Mondial Relay…),
  étiquette, numéro de suivi, point relais.
- **La commande textile** : chiffrage, passation, retours et échanges, remboursement
  partiel. La commande de La Folie Coffee (`lafoliecoffee/orders/`) sert de modèle
  pour la forme, pas pour le contenu : elle est construite autour du jour servi,
  du créneau et de l'heure limite.
- **Les comptes clients** : ils vivent dans `lafoliecoffee/account/` (inscription,
  connexion par code ou Google, adresses, sociétés). Un client textile est soit un
  compte de plus dans ce contexte, soit un contexte à lui : c'est la première
  décision à prendre, parce qu'elle dit si un même client a un seul compte pour les
  deux boutiques.

## 3. Les fronts et les paquets

| Pièce                                                             | Verdict | Pourquoi                                                                                                                                                                                                         |
| ----------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fold-ng`                                                         | ✅      | Le système d'écrans.                                                                                                                                                                                             |
| `packages/mailer`, `money`, `storage`, `endpoints`, `mail-blocks` | ✅      | Techniques, sans métier.                                                                                                                                                                                         |
| `packages/b2b-ui`                                                 | 🟡      | Les formulaires d'adresse et de société servent ; les consignes de livraison (créneaux, échéances, heure précise) non.                                                                                           |
| `packages/contracts`                                              | 🟡      | Contrats partagés entre l'API et les fronts, mélangés : une partie est technique, une partie parle de commandes et de jours servis.                                                                              |
| `apps/lfd-backoffice-frontend`                                    | ✅      | Le back-office se range déjà en espaces au sélecteur (Comptabilité, Analytics, Médiathèque, Ops, Admin) : le textile serait un espace de plus, et une entrée de plus dans Analytics.                             |
| `apps/lfc-ecommerce-frontend`                                     | 🟡      | Le parcours et le compte client servent de modèle, mais la boutique est construite autour du jour, du créneau et de l'heure limite. Une boutique textile serait plutôt une app neuve qui reprend ses composants. |

## 4. Les décisions de Hugo (2026-12-12)

1. **Un compte client à part.** Le client textile a son propre compte, distinct
   de celui de La Folie Coffee : les comptes clients sont à écrire pour le
   textile (§ 2, « Les comptes clients »).
2. **Une autre société, qui encaisse par Stripe.** Elle se déclare dans
   `legal-entities` et a sa propre suite de numéros de facture ; un compte de
   carte à elle dans `payment`.
3. **Retrait en boutique et expédition.** Le retrait reprend `handover` ;
   l'expédition par transporteur est à écrire.
4. **Un catalogue textile neuf, des services communs repris.** Le
   référentiel, le stock, la commande, l'expédition et les comptes clients du
   textile s'écrivent à neuf, dans de nouveaux blocs de la même API. Ils peuvent
   partir d'une copie de ce qui existe (déclinaisons, révisions, publication),
   copie assumée qui vit sa vie, sans code partagé avec `pim`. Les services qui
   ne savent pas ce qu'on vend se reprennent : encaissement, facture, société,
   e-mails, équipe et droits, médiathèque, Ops, passerelle, fold-ng. Le textile
   s'y branche par leurs canaux, et prend son espace au sélecteur du
   back-office.

**Pas de « kit de catalogue » pour l'instant.** Un catalogue qu'on composerait
à partir de briques, voire qu'un générateur produirait, a été envisagé et écarté
le 2026-12-12 : avec un seul exemple réel, l'abstraction serait dessinée sur la
boulangerie en devinant le textile. On abstrait au troisième exemple, pas au
premier — la règle même de `lafoliecoffee/shared/` (CLAUDE.md, § 3 : « deux
usages qui divergeront se dupliquent »). **Quand deux catalogues tourneront**,
on regardera ce qui leur est réellement commun, et on ne l'extraira que si ça
vaut son prix.

Un listing immobilier, évoqué au même moment, est un autre métier : une autre
application, peut-être un autre dépôt, qui ne reprendrait que l'outillage
technique.
