# Folie Events — le concept de la billetterie

> 🔴 **Le nom est « Folie Events »** (Hugo, 2026-12-24), comme l'adresse `folie-events.com` : c'est
> lui qu'on écrit partout où quelqu'un le lit. Les noms du code (`folie-event`, `folie_event_…`) et
> les documents d'avant gardent leur orthographe.

> 📝 **Doc concept, 2026-12-17.** Sur la branche `feat/folie-event`, le serveur des lots E1 à
> E5 est bâti, sauf le virement et l'export SIBIL ; rien n'est déployé, et ni le site public
> ni l'application de scan ne sont commencés (2026-12-22). Demande de Hugo : une application de
> billetterie événementielle, dans l'esprit de Weezevent, rangée comme la Folie
> Shop. Cette doc dit **quoi** faire et dans quel ordre ; elle propose, Hugo
> tranche (§ 6). Le plan technique vient après, et passera par `vitruve` : il
> touche à l'argent.

# Partie 1 — En simple

## 1. L'idée

Folie Event vend des **billets** pour des événements, les envoie sur le
téléphone du client, et les **contrôle à l'entrée**.

```mermaid
flowchart LR
  A["Créer l'événement<br/>date, lieu, tarifs, jauge"] --> B["Vendre<br/>page publique, paiement"]
  B --> C["Envoyer le billet<br/>e-mail, QR code"]
  C --> D["Contrôler à l'entrée<br/>scan, même sans réseau"]
  D --> E["Faire le bilan<br/>recettes, présents, clients"]
  E -.->|"réinviter"| A
```

Cinq personnes s'en servent :

| Qui                  | Ce qu'il veut                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------- |
| **Le client**        | acheter en moins d'une minute sur son téléphone, retrouver son billet, pouvoir le céder     |
| **L'équipe**         | ouvrir une vente seule, suivre les ventes, inviter, rembourser                              |
| **La communication** | nommer et habiller les événements, les festivals, les pass et les packages sans développeur |
| **La porte**         | scanner vite, savoir pourquoi un billet est refusé, continuer si le réseau tombe            |
| **La compta**        | des recettes justes par événement et par taux de TVA, et un état à montrer au fisc          |

## 2. Les mots

Chaque mot a un seul sens, dans le code comme à l'écran.

| Français          | Code              | Ce que c'est                                                                                                                  |
| ----------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| événement         | `event`           | ce qu'on annonce : un nom, une affiche, un lieu                                                                               |
| festival          | `series`          | un groupe d'événements sous un même nom et une même image, sur un week-end ou une saison                                      |
| rendez-vous       | `recurringEvent`  | un événement qui revient, chaque semaine par exemple : il prépare les dates à l'avance                                        |
| thème             | `theme`           | l'habillage d'une date : un nom, une affiche, un texte, et des tarifs si besoin                                               |
| ensemble          | `eventSet`        | une liste d'événements du même genre, où un tiroir pioche : « les soirées DJ », « les soirées fondue »                        |
| séance            | `session`         | une date et une heure de cet événement ; un événement simple en a une                                                         |
| jauge             | `capacity`        | le nombre de personnes admises à une séance, tous tarifs confondus                                                            |
| tarif             | `ticketType`      | « Prévente », « VIP », « Sur place » : un prix, un quota, une période de vente                                                |
| sélection         | `selection`       | ce que le client est en train d'acheter, places **gardées** pendant quelques minutes                                          |
| commande          | `order`           | un achat payé (ou gratuit) à **une** société, qui contient un ou plusieurs billets                                            |
| entité maître     | `ownerEntity`     | la société qui vend, encaisse et **facture le client**                                                                        |
| entité secondaire | `secondaryEntity` | une société de la maison **ou un partenaire extérieur**, associé à un événement, à qui l'entité maître doit reverser une part |
| partenaire        | `partner`         | une société qui n'est pas à nous : producteur, festival, restaurant, association                                              |
| reversement       | `payout`          | ce que l'entité maître a effectivement réglé à une entité secondaire                                                          |
| billet            | `ticket`          | le droit d'entrée d'**une** personne à **une** séance ; il porte le QR code                                                   |
| invitation        | `invitation`      | un billet gratuit émis par l'équipe, au nom de quelqu'un                                                                      |
| pass              | `pass`            | un nombre d'entrées à utiliser sur plusieurs événements au choix                                                              |
| package           | `bundle`          | une offre à un prix, faite de plusieurs tiroirs                                                                               |
| tiroir            | `slot`            | un choix à faire dans un package : « une soirée parmi cinq », « une boisson parmi trois »                                     |
| passage           | `admission`       | un scan à l'entrée, accepté ou refusé, avec sa raison                                                                         |

**Les noms montrés au client** (retenus par Hugo le 2026-12-17) :

| Ce que c'est                | Son nom              |
| --------------------------- | -------------------- |
| le pass à plusieurs entrées | **Folie Pass**       |
| le package à tiroirs        | **Folie à la carte** |
| la revente entre clients    | **Seconde Folie**    |
| la liste d'attente          | **Dernière Folie**   |

Ces noms sont des textes d'écran, jamais des noms de code. Le nom de
l'application n'est pas choisi. Marques et noms de domaine restent à vérifier.

⚠️ **À ne pas confondre avec le bloc `events`**, en production : lui range les
journées d'event de la boulangerie et leurs fiches de fonction
([`evenements/les-evenements.md`](../evenements/les-evenements.md)). Il ne
vend rien. Les deux restent séparés (§ 6, question 6).

## 3. Ce que fait le marché

Pages des éditeurs lues le 2026-12-17. « Annoncé » veut dire que l'éditeur
l'écrit, pas que nous l'avons essayé. Une case « — » veut dire **non trouvé sur
les pages lues**, pas « absent du produit ».

| Fonction                        | Weezevent                               | Shotgun                                   | Eventbrite                         | pretix                               |
| ------------------------------- | --------------------------------------- | ----------------------------------------- | ---------------------------------- | ------------------------------------ |
| Tarifs et quotas                | annoncé, prix libre compris             | —                                         | prix qui change par date ou volume | variantes, prix libre                |
| Codes promo, invitations        | annoncé                                 | billets exclusifs                         | —                                  | —                                    |
| Vente intégrée à son site       | annoncé                                 | page de marque                            | —                                  | annoncé                              |
| Liste d'attente                 | —                                       | automatique, débite dès qu'une place sort | automatique « à venir »            | automatique, deux jours pour acheter |
| File d'attente des gros départs | annoncé                                 | —                                         | annoncé                            | —                                    |
| Cession et revente              | —                                       | annoncé                                   | outils anti-revente « à venir »    | —                                    |
| Places numérotées               | annoncé                                 | —                                         | refonte « à venir »                | éditeur de plan                      |
| Scan                            | application gratuite et terminaux loués | annoncé                                   | annoncé                            | —                                    |
| Scan sans réseau                | annoncé                                 | —                                         | —                                  | —                                    |
| Vente sur place                 | annoncé                                 | annoncé                                   | —                                  | —                                    |
| Cashless                        | carte, bracelet ou gobelet NFC          | —                                         | —                                  | —                                    |
| Accréditations de l'équipe      | annoncé                                 | —                                         | —                                  | —                                    |
| Connaissance client, relances   | e-mail, SMS, push                       | e-mail, push, segments                    | e-mail, SMS « à venir »            | —                                    |

DICE fait référence pour les soirées, mais sa page professionnelle n'a pas pu
être lue : rien n'en est affirmé ici.

**Ce qu'on retient, éditeur par éditeur :**

- **Weezevent** : le contrôle d'accès complet, avec le scan sans réseau.
- **Shotgun** : la soirée pleine qui se remplit toute seule (liste d'attente,
  revente officielle), et le client qu'on connaît et qu'on fait revenir.
- **Eventbrite** : le tarif qui passe seul au palier suivant.
- **pretix** : les options vendues avec le billet, jamais sans lui.

### Pourquoi le faire nous-mêmes

Dit par Hugo le 2026-12-17, sur l'usage actuel de Weezevent :

| Le problème                                           | Ce que Folie Event doit prouver                                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Les commissions coûtent trop cher**                 | un coût total par billet plus bas, frais de carte et de fonctionnement compris |
| **Les clients n'arrivent pas à commander facilement** | plus d'acheteurs qui vont au bout, mesurés étape par étape (§ 4.2)             |
| **Faire varier les prix est difficile**               | des règles posées une fois, qui s'appliquent seules (§ 4.7)                    |
| **La revente de billets est difficile**               | un billet revendu en quelques gestes, sans passer par l'équipe (§ 4.8)         |

Ces trois derniers points sont donc **en V1**.

**Le gain sur les commissions reste à chiffrer.** Le tarif public de Weezevent
est de 2,5 % par billet vendu en ligne, 0,99 € TTC minimum, frais bancaires
inclus : 9 900 € pour 10 000 billets à 30 €. Nos vrais chiffres peuvent être
différents (cashless, location de terminaux, contrat). Il faut les relevés d'une
saison : billets vendus, prix moyen, total payé à Weezevent, par poste. On en
retire nos frais de carte, que Weezevent paie aujourd'hui dans sa commission.

## 4. Les fonctionnalités de Folie Event

**V1** : ce qu'il faut pour quitter Weezevent sur un premier événement, en
réglant les problèmes ci-dessus. **V2** : le reste du niveau du marché.
**V3** : si l'usage le demande.

### 4.1 Créer un événement

| Fonction                                                                       | Quand |
| ------------------------------------------------------------------------------ | ----- |
| Événement : nom, affiche, description, lieu, âge minimum, conditions d'entrée  | V1    |
| **Société qui vend et compte qui encaisse**, choisis par événement (§ 4.10)    | V1    |
| Une ou plusieurs séances, chacune avec sa jauge                                | V1    |
| Tarifs : prix, quota, période de vente, nombre maximum par commande            | V1    |
| Publier, mettre en pause, reporter, annuler                                    | V1    |
| **Rendez-vous récurrents** et thèmes hebdomadaires (ci-dessous)                | V1    |
| Dupliquer un événement passé                                                   | V1    |
| **Prix dynamique** : paliers et règles automatiques (§ 4.7)                    | V1    |
| Options : vestiaire, boisson, navette, parking, vendues avec un billet         | V2    |
| Tables et espaces VIP : une table, un nombre de places, un minimum, un acompte | V2    |
| **Pass et packages à tiroirs** (§ 4.9)                                         | V2    |
| Places numérotées sur un plan                                                  | V3    |

#### Les rendez-vous récurrents et leurs thèmes

Demande de Hugo, 2026-12-17 : préparer des événements qui reviennent, avec des
thèmes hebdomadaires. On règle le rendez-vous une fois, et les dates se préparent
toutes seules.

1. **Le rendez-vous** dit le jour, l'heure, le lieu, la jauge, les tarifs, la
   société et la période : « tous les jeudis à 18 h, de décembre à avril ».
2. **Les thèmes** s'y posent : le même toute la saison, une rotation (A, B, C, puis
   A), ou un thème choisi à la main pour une semaine.
3. **Le calendrier** montre toutes les dates avant de les créer. On en saute une, on
   en ajoute une, on change un thème.
4. **Les dates** sont créées en brouillon. L'équipe les publie une par une ou
   d'un coup, ou règle une ouverture automatique, par exemple trois semaines avant.

**Chaque date est un événement complet** : sa jauge, ses ventes, son bilan. On peut
donc annuler un jeudi, ou changer son prix, sans toucher aux autres.

**Changer le rendez-vous** ne touche que les dates encore en brouillon et jamais
modifiées à la main ; l'écran les liste avant de valider. Une date publiée se change
elle-même, pour que personne n'ait acheté autre chose que ce qui a lieu.

Les dates d'un rendez-vous, ou d'un thème, peuvent former un **ensemble** : un Folie
Pass « cinq jeudis au choix » s'appuie dessus (§ 4.9).

### 4.2 Vendre

| Fonction                                                                                                                       | Quand |
| ------------------------------------------------------------------------------------------------------------------------------ | ----- |
| Page publique de l'événement, pensée pour le téléphone, partageable ; **le billet en trois écrans** : choisir, payer, recevoir | V1    |
| **Prix affiché = prix payé** : tout frais éventuel est dans le prix dès la première page                                       | V1    |
| Achat **sans créer de compte** : un e-mail suffit, Apple Pay et Google Pay en premier                                          | V1    |
| Achat interrompu ou paiement refusé : les places restent gardées, on peut réessayer sans tout ressaisir                        | V1    |
| **Mesure du parcours** : combien commencent, où ils s'arrêtent, sur quel téléphone                                             | V1    |
| Places gardées pendant l'achat, puis rendues (« La sélection », ci-dessous)                                                    | V1    |
| Un billet par personne, nominatif si l'événement le demande                                                                    | V1    |
| Codes promo et tarifs cachés, ouverts par un lien ou un code                                                                   | V1    |
| Invitations, une par une ou par liste                                                                                          | V1    |
| **Liste d'attente** : une place se libère, le premier inscrit reçoit une offre limitée dans le temps                           | V2    |
| **File à débit contrôlé** pour les gros départs : rang et temps estimé affichés (§ 11)                                         | V1    |
| Liens par ambassadeur ou partenaire, pour savoir qui fait vendre                                                               | V2    |
| Vente intégrée à un autre site                                                                                                 | V3    |
| Payer à plusieurs, chacun sa part                                                                                              | V3    |

#### La sélection : un panier qui garde les places

Décidé par Hugo le 2026-12-17 : faire ce qui se fait de mieux. Le client peut
réunir **plusieurs soirées, options, pass et packages** dans un seul achat.

```mermaid
flowchart LR
  A["Il ajoute une soirée"] --> S["Sa sélection<br/>places gardées, 10 minutes"]
  B["Puis une autre,<br/>une option, un pass"] --> S
  S --> P["Il paie une fois"]
  P --> T["Tous ses billets"]
  S -.->|"temps écoulé"| L["Les places sont rendues,<br/>sa liste reste"]
```

| Fonction                                                                                         | Quand |
| ------------------------------------------------------------------------------------------------ | ----- |
| **Achat direct** : pour une seule soirée, on va du choix au paiement sans étape « panier »       | V1    |
| Plusieurs soirées et plusieurs tarifs dans une même sélection                                    | V1    |
| Places et prix gardés, avec le temps restant affiché                                             | V1    |
| Temps écoulé : la liste reste, un bouton reprend les places encore libres, **au prix du moment** | V1    |
| Envoyer chaque billet directement à la bonne personne                                            | V1    |
| Reprendre sa sélection sur un autre appareil, par un lien                                        | V2    |
| « Cette sélection existe en package, 8 € de moins » : l'outil propose le meilleur prix           | V2    |
| Suggestions utiles : vestiaire, navette, la soirée suivante du festival                          | V2    |

- **Le temps ne se rallonge pas en ajoutant une soirée** : sinon on garderait des
  places indéfiniment. Il est le même pour toute la sélection.
- Un nombre maximum de places par personne vaut pour toute la sélection.
- Si une des soirées est complète, on le dit tout de suite et le reste est gardé.
- **Soirées de plusieurs sociétés** : celles qui ont la même entité maître se paient
  en une fois. Si les maîtres diffèrent et que rien ne les réunit dans un package, le
  client paie société par société, en étant prévenu avant.

### 4.3 Le billet

| Fonction                                                                               | Quand |
| -------------------------------------------------------------------------------------- | ----- |
| Billet par e-mail et page web, avec un QR code unique ; PDF imprimable                 | V1    |
| Retrouver ses billets par un lien reçu à son adresse                                   | V1    |
| Ajout à Apple Wallet et Google Wallet                                                  | V2    |
| **Céder son billet** : l'ancien QR code meurt, le nouveau porteur reçoit le sien       | V1    |
| **Revente officielle** (§ 4.8)                                                         | V1    |
| QR code qui change toutes les quelques secondes, contre les captures d'écran revendues | V3    |

### 4.4 La porte

| Fonction                                                                                 | Quand |
| ---------------------------------------------------------------------------------------- | ----- |
| Scan au téléphone : vert ou rouge plein écran, son et vibration, jamais la couleur seule | V1    |
| Un refus dit **pourquoi** : déjà entré à 23 h 12 porte B, annulé, mauvaise date, cédé    | V1    |
| **Le scan marche sans réseau**, et se rattrape au retour                                 | V1    |
| Recherche par nom quand le téléphone du client est déchargé                              | V1    |
| Compteur en direct : entrés, attendus, jauge                                             | V1    |
| Accès temporaire pour un renfort d'un soir, qui s'éteint à la fin                        | V1    |
| Vente à la porte : le client scanne une affiche et paie **en ligne**, sur son téléphone  | V1    |
| Zones (VIP, backstage), et retour d'une même personne avec son billet                    | V2    |
| Options validées au scan (la boisson est bue une fois)                                   | V2    |
| Accréditations : artistes, presse, prestataires                                          | V3    |

### 4.5 L'argent

| Fonction                                                                                               | Quand |
| ------------------------------------------------------------------------------------------------------ | ----- |
| Paiement par carte, Apple Pay et Google Pay                                                            | V1    |
| Rembourser un billet ou une commande ; le billet remboursé ne passe plus la porte                      | V1    |
| Annuler un événement : rembourser tout le monde en un geste, suivi jusqu'au dernier, **frais compris** | V1    |
| Reporter : chacun choisit entre garder son billet et être remboursé                                    | V1    |
| Bilan par événement : vendus, invités, remboursés, recette par taux de TVA                             | V1    |
| Facture à la demande (entreprises)                                                                     | V1    |
| Billets d'entreprise payés par virement                                                                | V2    |
| Assurance annulation                                                                                   | V3    |

### 4.6 Faire revenir

| Fonction                                                                        | Quand |
| ------------------------------------------------------------------------------- | ----- |
| Confirmation, rappel la veille, message en cas de changement d'heure ou de lieu | V1    |
| Courbe des ventes, par tarif                                                    | V1    |
| Comparaison avec un événement passé au même nombre de jours avant la date       | V2    |
| Segments (habitués, VIP, pas revenus) et campagnes, avec accord du client       | V2    |
| Message après l'événement : avis, date suivante en avant-première               | V2    |
| SMS, notifications                                                              | V3    |

### 4.7 Le prix dynamique

Le prix suit des **règles que l'équipe écrit**, pas une formule opaque.

| Fonction                                                                                     | Quand |
| -------------------------------------------------------------------------------------------- | ----- |
| **Paliers** : le prix monte après tant de billets vendus, ou à une date, au premier des deux | V1    |
| **Prix plancher et plafond**, que rien ne dépasse                                            | V1    |
| Changer un prix à la main en pleine vente, sans toucher aux billets déjà vendus              | V1    |
| Simulation avant publication : « si tout se vend, la recette est de… »                       | V1    |
| Historique : quel prix, quand, par quelle règle ou par qui                                   | V1    |
| Règles de rythme : en avance sur l'objectif, le prix monte ; en retard, il baisse            | V2    |
| Prix conseillé d'après les événements passés, que l'équipe accepte ou refuse                 | V2    |

**Trois garanties pour le client** : le prix ne bouge plus dès que sa place est
gardée ; à un instant donné, tout le monde voit **le même prix** (jamais selon la
personne ou son téléphone) ; le palier en cours est annoncé.

### 4.8 La revente

```mermaid
flowchart LR
  V["Le vendeur remet<br/>son billet en vente"] --> P["Il apparaît sur la page<br/>de l'événement"]
  P --> A["Un client l'achète"]
  A --> N["L'acheteur reçoit<br/>un billet neuf"]
  A --> R["Le vendeur est<br/>remboursé"]
  V -.->|"pas vendu"| G["Il garde son billet"]
```

| Fonction                                                                                          | Quand |
| ------------------------------------------------------------------------------------------------- | ----- |
| Remettre en vente et retirer depuis son billet, sans écrire à l'équipe                            | V1    |
| **Prix de revente au choix de l'équipe**, par événement : prix du moment, prix payé ou prix libre | V1    |
| Réglage par événement : revente ouverte ou non, jusqu'à quand, frais retenus ou non               | V1    |
| Le vendeur garde son billet tant que personne n'a acheté                                          | V1    |
| Liste d'attente servie d'abord quand un billet revient                                            | V2    |

**Le réglage du prix de revente** (décidé par Hugo le 2026-12-17). Exemple : un
billet payé 20 €, quand le prix est monté à 35 €.

| Réglage            | L'acheteur paie           | Le vendeur reçoit                                | L'écart        |
| ------------------ | ------------------------- | ------------------------------------------------ | -------------- |
| **Prix du moment** | 35 €, le prix en cours    | 20 €, ou le prix du moment s'il est plus bas     | 15 € pour nous |
| **Prix payé**      | 20 €                      | 20 €                                             | aucun          |
| **Prix libre**     | ce que le vendeur demande | ce qu'il a demandé, dans les limites de l'équipe | aucun          |

Le réglage est figé sur le billet au moment où il est remis en vente : le changer
ensuite ne touche que les remises en vente suivantes.

⚠️ **Le prix libre au-dessus du prix payé est un autre chantier** : une carte ne
se rembourse pas au-delà du paiement. Il faudrait verser de l'argent à des
particuliers, avec un prestataire et des vérifications à étudier. La V1 propose
donc le prix libre **jusqu'au prix payé** ; la suite est la question 8 du § 6.

Le vendeur est **remboursé sur sa carte** : on n'ouvre pas de porte-monnaie et on
ne verse pas d'argent à des particuliers. Chaque revente coûte donc un
remboursement et un nouveau paiement, à chiffrer avec le prestataire.

### 4.9 Les pass et les packages

Demandé par Hugo le 2026-12-17. On en vend déjà : il les faut avant de basculer
une saison entière, pas pour un premier événement isolé.

**Le pass** : « 5 entrées parmi les soirées de la saison ». Chaque événement dit
s'il accepte ce pass, combien de places il lui réserve, et combien d'entrées il
coûte (une grande soirée peut en coûter deux).

**Qui décompte, et quand ?** Deux façons, réglées sur chaque pass :

|                          | **Le client réserve** (proposé par défaut)                      | **Décompte à la porte**                         |
| ------------------------ | --------------------------------------------------------------- | ----------------------------------------------- |
| Comment                  | il choisit l'événement depuis son pass et reçoit un vrai billet | il se présente, on scanne son pass              |
| Le pass est décompté     | à la réservation                                                | au scan                                         |
| Sa place                 | garantie                                                        | non garantie : si c'est complet, il n'entre pas |
| On sait combien viennent | oui                                                             | non                                             |
| S'il change d'avis       | il annule avant une heure limite, son entrée lui revient        | rien à faire                                    |
| Sans réseau à la porte   | comme tout billet                                               | risque : le même pass peut passer à deux portes |

La réservation est proposée par défaut : elle tient la jauge et le scan sans
réseau sans règle de plus. Un client qui réserve sans venir perd son entrée, sinon
il bloque une place pour rien.

**Le package à tiroirs** : un prix, plusieurs choix.

```mermaid
flowchart LR
  P["Week-end Folie<br/>un seul prix"] --> T1["Tiroir 1<br/>une soirée parmi cinq"]
  P --> T2["Tiroir 2<br/>un déjeuner parmi trois"]
  P --> T3["Tiroir 3<br/>vestiaire, inclus"]
```

| Fonction                                                                                    | Quand |
| ------------------------------------------------------------------------------------------- | ----- |
| Pass à N entrées, avec dates de validité et liste d'événements acceptés                     | V2    |
| Le client voit son solde, réserve et annule seul                                            | V2    |
| Package : chaque tiroir dit quoi choisir, combien, et le supplément éventuel d'un choix     | V2    |
| **Package composite** : chaque tiroir pioche dans un ensemble différent                     | V2    |
| Choisir à l'achat, ou plus tard avant une date limite, avec un rappel                       | V2    |
| Un événement annulé **rend l'entrée** au pass, ou se rembourse pour sa part dans un package | V2    |
| Pass nominatif ou à partager entre amis, réglé sur le pass                                  | V2    |
| **Entité maître et entités secondaires**, part de chacune, tableau de bord des reversements | V2    |
| **Partenaires extérieurs** : fiche, contrat, accès en lecture seule à leurs chiffres        | V2    |
| Pass illimité sur une saison                                                                | V3    |

**Le package composite** (demandé par Hugo le 2026-12-17) réunit des ensembles
différents. Exemple : une soirée DJ **et** une soirée fondue, à un seul prix.

```mermaid
flowchart LR
  P["DJ + Fondue<br/>un seul prix"] --> T1["Tiroir 1 : une soirée DJ"]
  P --> T2["Tiroir 2 : une soirée fondue"]
  T1 --> S1["Ensemble « soirées DJ »<br/>toutes les dates"]
  T2 --> S2["Ensemble « soirées fondue »<br/>toutes les dates"]
```

- L'équipe range chaque événement dans un ou plusieurs ensembles. Une date ajoutée
  à un ensemble devient un choix de plus dans tous les packages qui y piochent.
- Un tiroir peut aussi viser **une date précise**, ou tout un festival.
- Les places des deux soirées sont prises **ensemble ou pas du tout** quand le
  client choisit à l'achat. S'il choisit plus tard, seules les dates qui ont encore
  de la place lui sont proposées.
- Deux soirées qui se chevauchent sont signalées avant de payer.
- Le package cesse de se vendre quand un de ses tiroirs n'a plus aucune date libre.
- Chaque soirée donne son propre billet, scanné à son entrée.

**Un pass est un package à un seul tiroir**, « 5 parmi la saison », ouvert plus
longtemps. Un seul mécanisme sert donc les deux, sous deux écrans.

**Les règles qui évitent les ennuis :**

- Un pass ou un package peut réunir des événements de **plusieurs sociétés** : une
  entité maître le vend, et reverse leur part aux autres (ci-dessous).
- Un billet pris avec un pass ne se revend pas ; il s'annule et l'entrée revient.
- Le prix dynamique ne touche pas un pass déjà acheté.
- Le prix d'un package se **répartit** entre ses éléments : c'est ce qui donne la
  recette de chaque événement et la bonne TVA pour chaque part. Un repas et une
  soirée n'ont pas forcément le même taux : le composite rend cette répartition
  obligatoire, et sa règle est à valider avec la compta.

#### Plusieurs entités : une maître, des secondaires

Décidé par Hugo le 2026-12-17 : **une entité maître facture le client**, des
**entités secondaires** sont associées aux événements, et un tableau de bord tient
ce que la maître doit leur reverser.

```mermaid
sequenceDiagram
  participant C as Client
  participant M as Entité maître
  participant S as Entité secondaire (soirée fondue)
  C->>M: paie 60 €, un seul paiement
  M-->>C: deux billets, une seule facture
  Note over M,S: la soirée fondue a lieu
  Note over M: tableau de bord, 25 € à reverser
  M->>S: virement de 25 €, fait à la banque
  Note over M: marqué « reversé », solde à zéro
```

- **Sur quoi** : un événement, un package ou un pass a une entité maître. Un
  événement a zéro, une ou plusieurs entités secondaires.
- **Dans un package**, la maître est celle du package. Les événements qu'il contient
  gardent leur propre entité quand ils se vendent seuls ; vendus dans le package, leur
  entité y devient secondaire.
- **La part se fixe avant la mise en vente** : un montant ou un pourcentage, de zéro à
  la totalité, par type de recette, par événement, par tiroir, ou par entrée pour un pass. Elle est figée sur chaque billet
  vendu : la changer ensuite ne vaut que pour les ventes suivantes.
- **Elle est due quand la place est utilisée**, ou réservée sans venue. Avant la
  soirée, elle est « à venir ». Une entrée de pass jamais utilisée reste à la maître.
- **Un remboursement au client** annule la part. Si elle a déjà été reversée, elle
  vient en moins du reversement suivant.
- **Les billets offerts** ne donnent rien à reverser, sauf réglage contraire.
- Chaque billet nomme l'entité qui tient la soirée, en plus de celle qui vend.

Un paiement séparé par société a été écarté : le client verrait plusieurs débits, et
c'est impossible pour un pass, dont les soirées ne sont pas connues à l'achat.

**La part de la maître peut être à zéro** (demandé par Hugo le 2026-12-17). Exemple :
nous gardons le bar, l'autre prend toute la billetterie. Le partage se règle donc **par
type de recette** :

| Recette (exemple)                    | Entité maître | Entité secondaire | Suivi par l'outil               |
| ------------------------------------ | ------------- | ----------------- | ------------------------------- |
| Billets                              | **0 %**       | 100 %             | oui                             |
| Options vendues en ligne : vestiaire | 50 %          | 50 %              | oui                             |
| Boissons prépayées en ligne          | 100 %         | 0 %               | oui                             |
| Bar sur place                        | tout          | rien              | **non** : il est dans la caisse |

- **Net zéro** (décidé par Hugo le 2026-12-17) : la maître **retient les frais** avant de
  reverser. Elle ne gagne rien sur les billets, et n'y perd rien non plus. Exemple, avec
  des frais de carte supposés de 0,70 € : sur 30 €, elle retient 0,70 € et reverse
  29,30 €.
- Les frais retenus sont **ceux que le prestataire a réellement pris**, paiement par
  paiement, jamais une estimation. Ceux d'un billet remboursé restent dus s'il ne les
  rend pas : ils se retiennent aussi.
- Un achat qui mélange plusieurs recettes partage ses frais au prorata des montants.
- Ce réglage est le défaut quand la part de la maître est à zéro. Pour un autre partage,
  on choisit : retenus avant de partager, ou à la charge de la maître.
- L'écran de réglage montre le résultat sur un billet type, frais compris, et le relevé
  de la secondaire les affiche sur une ligne à part.
- Le bilan de l'événement rappelle l'accord (« bar pour nous »), sans en donner le
  montant : il ne connaît pas la caisse.
- **Si l'autre est une société de la maison**, le plus simple est souvent d'en faire
  l'entité maître : elle encaisse ses billets et il n'y a rien à reverser.

⚠️ **Avec un partenaire extérieur qui prend toute la billetterie**, la règle « l'événement
est toujours le nôtre » devient plus fragile : sur le papier, cela ressemble à une vente
pour son compte. Ce cas précis est à montrer à l'avocat et à l'expert-comptable, TVA
comprise, avant le premier contrat de ce type.

**Une entité secondaire peut être un partenaire extérieur** (demandé par Hugo le
2026-12-17) : un producteur, un festival co-marqué, un restaurant voisin.

|                              | Société de la maison                  | Partenaire extérieur                                  |
| ---------------------------- | ------------------------------------- | ----------------------------------------------------- |
| Peut être entité maître      | oui                                   | **non** : il ne vend ni n'encaisse par l'outil        |
| Peut être secondaire         | oui                                   | oui                                                   |
| Sa fiche                     | celle de nos sociétés, déjà existante | une fiche partenaire : raison sociale, SIRET, contact |
| Ce qu'il faut avant la vente | la part                               | la part **et un contrat signé**, déposé sur sa fiche  |
| Ce qu'il voit                | ses événements et son solde           | pareil, par un accès en lecture seule à lui           |
| Données des clients          | selon les droits de l'équipe          | **aucune** : des nombres, jamais un nom ni un e-mail  |

- Un partenaire se crée une fois et sert sur plusieurs événements. Il s'archive, il ne
  se supprime pas : ses reversements passés restent lisibles.
- Son logo peut s'afficher sans qu'il touche une part, et l'inverse aussi : être
  affiché et être payé sont deux réglages.
- Ses coordonnées bancaires sont sensibles : un changement d'IBAN se confirme par une
  seconde personne, et ne s'accepte jamais sur un simple e-mail. C'est la fraude
  classique au faux virement.

**L'événement est toujours le nôtre** (décidé par Hugo le 2026-12-17). Nous vendons
nos billets, et le partenaire est payé pour sa contribution. L'outil ne vend donc
jamais les billets d'un événement qui appartient à un autre : ce serait encaisser pour
le compte d'un tiers. Chaque contrat doit le dire clairement, car c'est lui qui fait
foi, pas l'outil.

**Le tableau de bord des reversements**

| Entité secondaire (exemple) | À venir | Dû      | Reversé | **Reste à reverser** |
| --------------------------- | ------- | ------- | ------- | -------------------- |
| Restaurant Les Arcs         | 1 200 € | 4 500 € | 3 000 € | **1 500 €**          |
| Société du festival         | 800 €   | 2 000 € | 2 000 € | **0 €**              |

| Fonction                                                                          | Quand |
| --------------------------------------------------------------------------------- | ----- |
| Le reste à reverser par entité, par événement et par période                      | V2    |
| Le détail jusqu'au billet : quel achat, quelle part, quel remboursement           | V2    |
| Frais retenus affichés à part, pour l'entité secondaire comme pour nous           | V2    |
| Saisir un reversement : date, montant, référence du virement, événements couverts | V2    |
| Relevé à envoyer à l'entité secondaire, et export pour la compta                  | V2    |
| L'entité secondaire voit **sa** ligne et ses événements, jamais ceux des autres   | V2    |
| Alerte sur un reste à reverser qui traîne                                         | V3    |

**L'outil ne fait aucun virement.** Il dit combien, et garde la trace de ce qui a été
réglé. Le virement part de la banque, fait par quelqu'un.

⚠️ **À valider par l'expert-comptable et un avocat avant de bâtir** : la pièce qui
accompagne un reversement (facture de la secondaire, ou établie pour elle), la TVA
entre les entités et vis-à-vis du client, une part calculée hors taxe ou toutes
taxes, comment facturer les frais retenus, l'accord écrit, et quelle entité déclare la
billetterie. Si un package ajoute un jour l'hébergement ou le transport, vérifier
aussi les règles des forfaits touristiques. Rien de cela n'a été étudié ici.

#### Des pass à leur nom, et les festivals co-marqués

« Folie Pass » et « Folie à la carte » sont les noms des familles. **La
communication nomme elle-même** chaque pass, chaque package et chaque festival,
sans passer par un développeur (demandé par Hugo le 2026-12-17).

**Unlimited Folie** est le nom d'un **festival** co-marqué, qui accueille des
artistes techno toute la saison. Ce n'est pas le nom d'un pass : ses pass ont
chacun le leur.

```mermaid
flowchart TB
  F["Festival : Unlimited Folie<br/>nom, logo, couleurs, partenaires"] --> E1["Soirée de janvier"]
  F --> E2["Soirée de février"]
  F --> E3["Date ajoutée en mars"]
  PA["Un pass du festival<br/>nommé par la communication"] -->|"donne accès à"| F
```

| Fonction                                                                                                         | Quand |
| ---------------------------------------------------------------------------------------------------------------- | ----- |
| Logos et noms des partenaires sur un événement et son billet                                                     | V1    |
| **Festival** : un nom, une image, une page qui liste ses dates et ses pass                                       | V2    |
| Nom, image et texte de chaque pass et package, **saisis par la communication**, avec un aperçu avant publication | V2    |
| Un pass ouvert à **tout le festival** : une date ajoutée en cours de saison y entre seule                        | V2    |
| Billet, pass et e-mails aux couleurs du festival                                                                 | V2    |
| Bilan du festival entier, en plus de celui de chaque date                                                        | V2    |

- **Deux droits séparés** : la communication change le nom, l'image et les textes ;
  le prix, le nombre d'entrées et les événements acceptés restent à qui gère les
  ventes. Renommer ne peut donc pas changer ce qui est vendu.
- **Un nom se change même en pleine vente.** Le pass garde la même identité : les
  clients qui l'ont déjà voient le nouveau nom, leur facture garde l'ancien.
- La page affiche toujours, sous le nom, **ce que le pass donne** (« 3 entrées,
  jusqu'au 30 avril »). Cette ligne est écrite par l'outil à partir des règles :
  un nom ne peut pas promettre autre chose.
- Retirer une date d'un festival ne l'enlève pas aux pass déjà vendus : le client
  garde ce qu'on lui a annoncé, ou son entrée lui revient.
- Le partenaire prête son image. S'il touche une part, il est **entité secondaire** des
  dates du festival (plus haut). Il n'encaisse rien par l'outil et ne reçoit aucune
  donnée de client sans l'accord de celui-ci.

### 4.10 La société et l'encaissement

Demandé par Hugo le 2026-12-17 : chaque événement dit **qui vend** et **où
arrive l'argent**.

| Événement (exemple) | Société qui vend        | Compte d'encaissement   |
| ------------------- | ----------------------- | ----------------------- |
| Soirée Folie Coffee | La Folie Coffee         | Stripe Folie Coffee     |
| Concert aux Arcs    | La Folie Douce Les Arcs | CB Folie Douce Les Arcs |

- La société qui vend est l'**entité maître** ; des entités secondaires peuvent être
  associées à l'événement (§ 4.9).
- On choisit d'abord la société ; l'écran ne propose ensuite que **ses** comptes.
  Encaisser sur le compte d'une autre société est refusé : elle toucherait
  l'argent d'une vente qu'elle n'a pas faite.
- La société choisie est celle qu'on lit sur la page de vente, le billet, les
  conditions de vente, la facture et le bilan.
- **Après le premier billet émis, la société ne change plus.** Le compte peut
  changer, parmi ceux de la même société : les nouveaux achats y vont, les
  anciens billets se remboursent depuis le compte qui les a encaissés.
- Sans société ou sans compte prêt, un événement payant ne se publie pas. Un
  événement gratuit n'a besoin que de la société.
- Une commande n'a toujours qu'**une société qui vend** : celle de l'événement, ou
  celle choisie sur le package ou le pass.

### 4.11 Les événements gratuits et les billets offerts

Demandé par Hugo le 2026-12-17. Deux besoins différents :

|                       | **Événement gratuit**                                        | **Billet offert**                       |
| --------------------- | ------------------------------------------------------------ | --------------------------------------- |
| À quoi ça sert        | tenir la jauge : savoir combien viennent, et arrêter à temps | inviter quelqu'un à un événement payant |
| Qui le prend          | le client, seul, sur la page publique                        | l'équipe le donne                       |
| Ce qu'il faut         | un nom et un e-mail, **aucun paiement**                      | un bénéficiaire et un motif             |
| Compte d'encaissement | aucun                                                        | celui de l'événement, inutilisé         |

| Fonction                                                                       | Quand |
| ------------------------------------------------------------------------------ | ----- |
| Inscription gratuite en deux écrans : choisir, recevoir son billet             | V1    |
| Nombre maximum de places par personne                                          | V1    |
| Rappel la veille avec un bouton **« je ne viens plus »**, qui rend la place    | V1    |
| Entrée sans billet : la porte ajoute une personne d'un geste, et la jauge suit | V1    |
| Compteur de sorties, pour faire entrer quand quelqu'un part                    | V1    |
| Billet offert : un par un, par liste, ou par un lien à usage limité            | V1    |
| Motif (artiste, presse, partenaire, geste commercial) et nom de qui l'a offert | V1    |
| Quota d'offerts par événement, et par personne de l'équipe                     | V1    |
| Bilan des offerts : combien, par qui, à quelle valeur, combien sont venus      | V1    |
| Ouvrir plus de places que la jauge, pour compenser les absents                 | V2    |
| Offrir un Folie Pass ou un package                                             | V2    |

**Le vrai problème du gratuit, ce sont les absents** : sans paiement, on s'inscrit
et on ne vient pas. Le rappel est la première réponse. Ouvrir plus de places que la
jauge vient ensuite, quand l'historique dira combien d'inscrits viennent vraiment.

**Deux compteurs, jamais confondus** : les places **données** et les personnes
**présentes**. La porte s'arrête sur les présents : la sécurité du lieu ne se calcule
pas sur des inscriptions.

- Un billet offert ou gratuit **prend une place** comme un autre, se scanne pareil et
  ne se revend pas. Il se rend, ou se cède si l'équipe l'autorise.
- Un événement gratuit peut vendre des options payantes : il lui faut alors un
  compte d'encaissement.
- Un événement gratuit qui a déjà des inscrits ne devient pas payant pour eux.

### 4.12 Ce qu'on ne fait pas

- **Pas de place de marché.** Un partenaire est associé à **nos** événements ; il ne
  crée pas les siens et n'ouvre pas de vente. On ne vend pas les billets d'organisateurs tiers :
  garder puis reverser l'argent des autres est un autre métier, réglementé. Les
  sociétés de la maison encaissent chacune sur leur compte ; le cas des packages
  entre sociétés est traité au § 4.9, et à valider.
- **Pas de cashless maison.** Porte-monnaie, caisses de bar, bracelets et
  remboursement des soldes font un produit entier. S'il en faut, on branche un
  prestataire.
- **Pas d'espèces ni de terminal de carte à la porte en V1.** Notre système
  n'encaisse pas au comptoir : c'est le rôle d'une caisse certifiée.
- **Pas de frais cachés, et pas de bénéfice à la revente en V1** (§ 4.8).

## 5. Les cinq choses à ne pas rater

1. **Ne jamais survendre.** Deux personnes qui veulent la dernière place en même
   temps : une seule l'a, même un soir d'ouverture des ventes.
2. **Ne jamais bloquer la porte.** Réseau coupé, serveur arrêté : on scanne.
3. **Un billet, une entrée.** Une copie est refusée, en disant quand l'original
   est passé.
4. **Payé veut dire billet reçu.** Un paiement sans billet se voit et se répare
   seul, avant que le client écrive.
5. **Une annulation se tient.** Tout le monde est prévenu et remboursé, et on
   sait qui ne l'est pas encore.

## 6. Ce que Hugo doit trancher

| #   | Question                                                                     | Proposition                                                                                                                                       |
| --- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Quels sont nos vrais coûts chez Weezevent ?                                  | Sortir les relevés d'une saison, par poste (§ 3) : c'est ce qui dira si on gagne de l'argent                                                      |
| 2   | Quels événements, et combien par an ?                                        | Les nôtres seulement ; le type (soirée, concert, dîner) fixe la TVA et les déclarations                                                           |
| 3   | « CB Folie Douce Les Arcs » : quel contrat, chez quelle banque ?             | Il faut un contrat de vente **à distance** ; celui du terminal de la caisse ne suffit sans doute pas. La banque dit quel branchement écrire (§ 8) |
| 4   | Le client a-t-il un compte ?                                                 | Aucun compte en V1 ; plus tard, un compte propre à Folie Event, comme pour la Folie Shop                                                          |
| 5   | Places numérotées ?                                                          | Non en V1 ; des tables en V2                                                                                                                      |
| 6   | Un lien avec le bloc `events` du fournil ?                                   | Non en V1 ; plus tard, un événement qui a besoin de production le lui signale par un canal                                                        |
| 7   | Qui scanne, avec quoi ?                                                      | Les téléphones de l'équipe, par une page web installable ; à essayer dans le noir                                                                 |
| 8   | En prix libre, un vendeur peut-il revendre **plus cher** qu'il n'a payé ?    | Non en V1 : libre jusqu'au prix payé. Au-delà, il faut verser un gain à un particulier (§ 4.8)                                                    |
| 9   | La revente est-elle ouverte avant que l'événement soit complet ?             | Non par défaut : avant, elle concurrence nos propres ventes                                                                                       |
| 10  | Le cashless de Weezevent sert-il aujourd'hui ?                               | Si oui, le garder à part et vérifier d'abord qu'il marche sans leur billetterie                                                                   |
| 11  | Combien de sociétés, et l'équipe d'un lieu voit-elle les ventes des autres ? | Chaque équipe ne voit que les événements de sa société ; à décider avant E1, car cela touche toutes les lectures                                  |
| 12  | Quelle offre Cloudflare avons-nous ?                                         | À vérifier avant le lot E7 : Waiting Room demande Business ou Enterprise (§ 11)                                                                   |
| 13  | Comment se calcule la part d'une entité secondaire ?                         | Un pourcentage ou un montant par type de recette, frais retenus d'abord ; hors taxe ou toutes taxes : à voir avec la compta                       |
| 14  | Que devient une entrée de pass jamais utilisée ?                             | Perdue à la date de fin, annoncée à l'achat et rappelée un mois avant ; à faire valider                                                           |
| 15  | Qui sont les premiers partenaires, et sous quel contrat ?                    | Un modèle de contrat unique, relu par un avocat : il dit que l'événement est le nôtre et comment la part se calcule (§ 4.9)                       |

---

# Partie 2 — La technique

## 7. La place du bloc

La même forme que la Folie Shop
([`folie-shop/le-catalogue.md`](../folie-shop/le-catalogue.md), § 2) : dans
la même API, et extractible.

| Règle                                                              | État au 2026-12-17                        |
| ------------------------------------------------------------------ | ----------------------------------------- |
| Dossier `src/folie-event/`, une ligne de matrice (`CLAUDE.md` § 3) | fait                                      |
| `FolieEventModule`, la racine du bloc                              | créé vide, **pas monté** dans `AppModule` |
| Schéma Postgres `folie_event`, modèles `FolieEvent*`               | à faire, au premier lot                   |
| Routes sous `/folie-event`, aucune clé étrangère qui entre ou sort | à faire, au premier lot                   |

La matrice n'ouvre aujourd'hui que `staff` et `platform`. Les canaux ci-dessous
s'ouvriront chacun avec le lot qui s'en sert.

```mermaid
flowchart TB
  subgraph FE["folie-event"]
    P["programme<br/>événements, séances, tarifs"]
    S["ticketing<br/>jauge, commande, billet"]
    A["admission<br/>scan, passages"]
    R["audience<br/>clients, campagnes (V2)"]
    P --> S --> A
    S --> R
    A --> R
  end
  S -->|"encaisser, rembourser"| PAY["payment"]
  P -->|"qui vend"| LE["legal-entities"]
  S -->|"facture à la demande"| INV["invoicing"]
  S -->|"billet, annulation"| MAIL["mail"]
  P -->|"affiches"| MEDIA["media"]
```

| Bloc existant    | Ce qu'on en reprend                                              | Ce qu'il faut y ajouter                                                            |
| ---------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `payment`        | encaisser et rembourser pour un sujet opaque, webhook, balayages | un `subject_type` et son implémenteur ; le choix du compte **par événement** (§ 8) |
| `invoicing`      | facture et avoir                                                 | l'application au `CHECK` de `issuing_application`                                  |
| `legal-entities` | les sociétés qui vendent                                         | le lien entre société et compte d'encaissement (§ 8)                               |
| `mail`           | envoi, suivi, rebonds                                            | les modèles, une marque Folie Event                                                |
| `media`          | les affiches                                                     | implémenter `media/channels/carriers/`                                             |
| `staff`          | équipe et droits                                                 | des ressources de droits ; l'accès d'un soir est à concevoir                       |

Ces constats viennent de
[`folie-shop/inventaire-des-blocs.md`](../folie-shop/inventaire-des-blocs.md)
(2026-12-12) et seront rouverts au moment du plan.

## 8. Société et compte : ce qui manque au code

Lu dans le code et la doc de `payment` le 2026-12-17.

| Ce qui existe                                                                                    | Ce qu'il faut ajouter                                                                                                         |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Plusieurs sociétés se déclarent dans `legal-entities`, et `EntitiesInService` les liste          | ouvrir `folie-event → legal-entities/channels/`                                                                               |
| Chaque paiement garde son compte ; relire, annuler et rembourser le lisent sur la ligne          | rien : changer de compte en cours de vente est déjà sûr de ce côté                                                            |
| 🔴 Le compte se choisit **par type de sujet** (`CardAccountChoice`), l'appelant n'en nomme aucun | un choix **par sujet** : Folie Event passe le compte retenu par l'événement, `payment` vérifie qu'il existe et qu'il est prêt |
| Le registre `CARD_ACCOUNTS` ne dit pas à quelle société appartient un compte                     | ce lien, et une lecture « les comptes prêts de cette société » dans `payment/channels/`                                       |
| Un seul compte, `lfc-stripe`, et un seul prestataire, Stripe                                     | le compte des Arcs ; si sa banque n'est pas Stripe, **un nouvel adaptateur**                                                  |

Le choix par type reste le défaut de La Folie Coffee : ses appels ne changent
pas. Un compte s'ajoute aujourd'hui par du code, une migration et des secrets,
pas à l'écran. C'est tenable pour quelques sociétés, pas pour des dizaines.

⚠️ **Un compte bancaire classique est le morceau le plus incertain.** Le port du
prestataire a été dessiné sur Stripe ; une banque n'a souvent qu'une page de
redirection et rembourse parfois à la main
([`payment/feuille-de-route.md`](../payment/feuille-de-route.md), § 4.2). Or la
revente et l'annulation en un geste ont besoin d'un remboursement automatique :
c'est **le** critère à vérifier auprès de la banque. Le plan le plus simple est
d'ouvrir un compte Stripe au nom des Arcs.

## 9. Les invariants

À faire porter par les agrégats, et par la base quand deux requêtes se croisent.

- **Jauge** : `gardés + vendus + invités ≤ capacité` par séance, et le même
  calcul par quota de tarif. L'écriture est conditionnelle en base : lire puis
  écrire laisserait passer la dernière place deux fois.
- **Présents** : `entrées − sorties`, billets scannés et entrées sans billet
  comprises, comparé au maximum du lieu. Ce maximum ne se dépasse par aucun réglage,
  même quand on ouvre plus de places que la jauge.
- **Gratuit** : un billet à zéro euro ne passe jamais par `payment`. Le prix zéro et
  l'offert sont deux choses : l'offert garde le prix du tarif, son motif et son auteur.
- **Rendez-vous** : une seule date créée par rendez-vous et par jour prévu, tenue par
  une contrainte d'unicité ; relancer la préparation ne crée pas de doublon. Une date
  sautée reste notée, pour ne pas revenir. L'heure est celle de Paris, changement
  d'heure compris. La date garde une **copie** des réglages, pas un lien vivant.
- **Sélection** : une seule échéance pour toutes ses places. Elles se prennent
  toujours dans le même ordre, et une place gardée appartient à une seule sélection.
- **Place gardée** : elle expire. Un paiement qui arrive après l'expiration
  reprend une place s'il en reste ; sinon il est remboursé et le client prévenu.
- **Billet** : `valid → used`, `valid → cancelled`, `valid → transferred`. Une
  cession émet un **nouveau** billet et tue l'ancien. Rien ne s'efface.
- **Émission** : elle est idempotente ; un webhook rejoué n'émet pas deux billets.
- **Pass** : `entrées utilisées ≤ entrées achetées`. Réserver décompte le pass **et**
  prend la place dans la même écriture : jamais l'un sans l'autre. Le solde se lit
  sur un registre de mouvements (achat, réservation, retour, expiration), pas sur un
  compteur qu'on corrige.
- **Partenaire** : il n'est jamais entité maître, et un événement payant ne se publie pas
  avec un partenaire sans part fixée ni contrat déposé. Sa fiche vit dans Folie Event,
  pas dans `legal-entities`, qui ne tient que les sociétés qui vendent et encaissent.
- **Reversement** : la part est figée sur le billet à la vente, en centimes. Le reste à
  reverser se calcule sur un registre (à venir, dû, annulé, reversé), jamais sur un
  compteur qu'on corrige. Un reversement saisi par erreur s'annule par un mouvement
  contraire. `parts des secondaires ≤ prix payé` sur
  chaque billet, l'égalité étant permise : la maître peut ne rien garder.
  Les frais retenus sont un mouvement du même registre, écrit quand le prestataire les
  donne ; le bloc `payment` ne les lit pas aujourd'hui (vérifié le
  2026-12-17) : c'est à y ajouter.
- **Composite** : les places de plusieurs séances se prennent dans une seule
  transaction, toujours dans le même ordre, pour que deux achats croisés ne se
  bloquent pas l'un l'autre.
- **Package** : les parts de prix sont figées à l'achat et leur somme égale le prix
  payé, au centime près. Un tiroir non choisi garde une valeur, jamais une place.
- **Société et compte** : le compte appartient à la société ; la société est figée
  au premier billet émis.
- **Prix** : figé dès que la place est gardée, puis sur la commande, en centimes,
  avec son taux de TVA et la règle qui l'a donné. Un seul calcul sert la page, la
  commande et la simulation ; plancher et plafond sont refusés par l'agrégat.
- **Palier au volume** : il se lit sur le même compteur que la jauge, dans la même
  écriture. Deux achats simultanés ne prennent pas tous deux le dernier billet
  au prix bas.
- **Revente** : la place ne repasse pas par la jauge. Dans une seule transaction,
  l'ancien billet meurt et le neuf naît **après** le paiement de l'acheteur ; le
  remboursement du vendeur part ensuite, suivi jusqu'à son aboutissement. Un
  billet déjà scanné ne se revend pas, un billet en vente scanné sort de la vente.

### Pourquoi pas le bloc `shop-cart`

Le panier de La Folie Coffee garde une liste d'articles, sans calcul de prix et
sans échéance (`folie-shop/inventaire-des-blocs.md`, § 2). Ici, ajouter une ligne
**prend une place dans la jauge**, dans la même écriture, et la rend à l'échéance.
La sélection vit donc dans `ticketing`, avec la jauge.

## 10. Le scan sans réseau

Le QR code contient un identifiant opaque **signé**, sans nom ni e-mail. Le
téléphone charge avant l'ouverture la liste des billets de la séance et la clé
publique qui vérifie les signatures.

```mermaid
sequenceDiagram
  participant T as Téléphone de la porte
  participant API as folie-event
  T->>API: charge la séance (billets, annulations, clé publique)
  Note over T: le réseau tombe
  T->>T: vérifie la signature, l'état, les passages connus
  T->>T: décide et garde le passage en local
  Note over T: le réseau revient
  T->>API: envoie les passages en lot
  API-->>T: passages des autres portes, annulations
```

**La limite, à dire à l'équipe** : deux téléphones **tous deux hors ligne** ne se
voient pas, ni pour les billets, ni pour le nombre de présents. Une copie peut alors entrer une fois par porte ; le doublon est
signalé au retour du réseau. Aucune architecture sans lien entre les portes ne
l'évite. La parade est un réseau local ou une seule porte par catégorie.

Les passages partent en lot aussi quand le réseau va bien : la base de production
est facturée à l'opération et loin de l'API.

## 11. Les gros départs : une file à débit contrôlé

Folie Event partage le conteneur et la base de La Folie Coffee, et l'API tourne
aujourd'hui sur **une seule instance** (`max_instances: 1` dans
`apps/lfd-api/wrangler.jsonc`, lu le 2026-12-17). Sans protection, une ouverture
de vente très attendue ralentirait la prise de commande de la boulangerie.

**Principe, proposé par Hugo le 2026-12-17** : les achats passent par une file qui
laisse entrer un nombre fixé de personnes par seconde. Le débit est un réglage.

```mermaid
flowchart LR
  C["Clients"] --> PG["Page de l'événement<br/>servie par le cache"]
  PG -->|"acheter"| F["La file, dans la passerelle<br/>N entrées par seconde"]
  F -->|"laissez-passer signé,<br/>quelques minutes"| R["Garder la place<br/>réponse immédiate"]
  R --> P["Payer"]
  F -.->|"en attente"| W["Votre rang,<br/>le temps estimé"]
```

**La file est avant la commande, pas dedans.** L'autre lecture serait d'accepter
toutes les commandes et de les traiter une à une derrière. Elle est écartée : le
client croirait avoir sa place, puis apprendrait que non. Ici il attend
**avant**, et dès qu'il est entré la réponse est immédiate.

| Règle                                                                                       | Pourquoi                                                        |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| La file vit **dans la passerelle**, devant l'API                                            | une file dans l'API prendrait elle-même la charge qu'elle évite |
| Deux réglages : entrées par seconde, et personnes en cours d'achat                          | un bon débit ne suffit pas si les gens restent longtemps        |
| L'API refuse de garder une place sans laissez-passer valide, quand la file est active       | appeler l'API en direct ne doit pas la contourner               |
| Le laissez-passer est signé, à usage d'une personne et d'un événement, limité dans le temps | il ne se partage pas et ne se garde pas                         |
| Elle ne s'affiche que si le débit est dépassé                                               | un petit événement ne la voit jamais                            |
| Quand il reste moins de places que de personnes devant, on le dit                           | personne n'attend une heure pour rien                           |
| **Jamais dans la file** : le paiement d'une place gardée, le retour du prestataire, le scan | ce sont les gestes qu'il ne faut pas faire attendre             |
| File en panne : l'achat se ferme avec un message, il ne s'ouvre pas en grand                | la boulangerie passe avant                                      |

**Ordre de grandeur** : à 5 entrées par seconde, 300 personnes par minute, donc
1 500 en cinq minutes. Le bon chiffre viendra d'un **essai de charge** qui mesure
en même temps le temps de réponse de La Folie Coffee.

**Avec quoi** : Cloudflare vend une salle d'attente toute faite, Waiting Room,
avec ces deux mêmes réglages. Sa doc la réserve aux offres Business et Enterprise,
et son débit se règle à partir de 200 entrées par minute, soit 3 par seconde. À
comparer, prix compris, avec une file à nous sur un Durable Object. **Le produit
existant d'abord**, si notre offre y donne droit.

La passerelle porte déjà des limites de débit (`ratelimits` de
`gateway/wrangler.toml`), mais elles **refusent** l'excédent au lieu de le faire
patienter. Elles restent utiles contre les robots, pas à la place de la file.

### Le travail de fond, avec ce qu'on a déjà

Rembourser 2 000 personnes, émettre ou envoyer 2 000 billets : personne n'attend à
l'écran, mais il faut un débit contrôlé, des reprises et un suivi.

**Pas de BullMQ, donc pas de Redis** (décidé par Hugo le 2026-12-17). On reprend
deux mécanismes déjà en place, lus dans le code ce jour-là :

- **La boîte d'envoi** (`src/platform/outbox/`) garde le fait dans la même
  transaction que l'état, réessaie jusqu'à dix fois avec un délai croissant, puis
  laisse l'échec visible et rejouable.
- **Les remboursements par carte** sont des demandes en base, reprises une à une par
  un balayage qui en prend un nombre limité à chaque passage.

Un envoi ou un remboursement en masse suit la seconde forme : **une ligne par
personne à traiter**, dans le schéma de Folie Event, et un balayage qui en prend N
par passage. Ce nombre est le débit ; les lignes donnent le suivi (« 1 840 sur
2 000, 3 en échec »). Chaque ligne porte une clé : la traiter deux fois reste sans
effet.

⚠️ **Ne pas verser 2 000 faits d'un coup dans la boîte d'envoi** : toute l'API la
partage, et son relais livre une livraison après l'autre, 200 au plus par passage.
Ceux de La Folie Coffee attendraient derrière. Un seul fait y entre,
« événement annulé » ; son abonné prépare les lignes.

Tant que la file et l'essai de charge ne sont pas faits, **on n'ouvre pas de vente
à fort trafic**.

## 12. Les obligations

⚠️ Relevé de lecture, **pas un avis juridique** : à valider par l'expert-comptable
ou un avocat avant la première vente.

| Sujet                          | Ce qui a été lu                                                                                                                                                                                                                                      | Conséquence pour l'outil                                                                                                            | Source                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Billet obligatoire             | Dès qu'il y a un prix d'entrée, discothèques comprises, un billet est délivré ou enregistré avant l'accès. Les manifestations sportives sont hors de ce dispositif                                                                                   | aucune entrée payante sans billet, vente à la porte comprise                                                                        | BOFIP                   |
| Contenu                        | Exploitant, spectacle et séance, catégorie, prix ou gratuité, numéro d'opération                                                                                                                                                                     | ces données figées sur chaque billet, **invitations comprises**                                                                     | BOFIP                   |
| Conservation                   | 6 ans en général, dont 3 au moins sur support informatique ; interrogeable en clair lors d'un contrôle                                                                                                                                               | un export lisible, jamais d'effacement des données fiscales                                                                         | BOFIP                   |
| **Déclaration du logiciel**    | L'utilisateur déclare la mise en service à la direction départementale des finances publiques **au plus tard à la première utilisation**, puis chaque modification. Le cas d'un logiciel développé pour soi n'est pas traité à part dans le texte lu | une démarche **avant** la première vente, sans doute **par société** qui vend ; la portée de « toute modification » est à clarifier | BOFIP                   |
| Déclaration culturelle (SIBIL) | Les titulaires d'une licence d'entrepreneur de spectacles vivants transmettent leurs données chaque trimestre                                                                                                                                        | un export, si nos événements en relèvent                                                                                            | Ministère de la Culture |
| Rétractation                   | Pas de droit de rétractation pour ces billets (L. 221-28, 12° du code de la consommation), d'après un extrait de la DGCCRF                                                                                                                           | le dire avant le paiement                                                                                                           | DGCCRF, extrait         |
| Frais en cas d'annulation      | La DGCCRF relève comme abusives les clauses qui gardent les frais de service                                                                                                                                                                         | on rembourse tout                                                                                                                   | DGCCRF, extrait         |
| Revente                        | La revente habituelle sans l'autorisation de l'organisateur est punie, la fourniture de moyens aussi (article 313-6-2 du code pénal)                                                                                                                 | notre revente officielle est une autorisation à écrire aux CGV                                                                      | DGCCRF, extrait         |
| TVA                            | **Non établie.** 5,5 % pour un billet donnant exclusivement accès à certains concerts ; 2,1 % existe pour des spectacles vivants ; le taux d'une soirée en discothèque n'a pas été trouvé                                                            | le taux est une donnée du tarif, jamais une constante                                                                               | extraits, à confirmer   |
| Pass et packages               | **Non étudié** : quand la TVA est due sur un pass vendu d'avance, le prix à afficher sur le billet, la vente et la refacturation **entre sociétés**                                                                                                  | à demander à l'expert-comptable avant le lot E8                                                                                     | —                       |
| Offerts et gratuits            | Le contenu du billet mentionne la gratuité (BOFIP). **Non étudié** : le traitement des billets offerts en compta et en TVA                                                                                                                           | la valeur et le motif de chaque offert sont gardés                                                                                  | BOFIP, partiel          |

« Extrait » : lu dans un résultat de recherche, la page elle-même refusant la
lecture automatique. Les droits d'auteur (SACEM) et la taxe sur les spectacles
n'ont pas été étudiés. S'y ajoutent nos règles : accessibilité, registre RGPD,
et accord du client avant toute campagne.

## 13. Les lots proposés

| Lot | Contenu                                                                                                                                                      | On peut alors…                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| E1  | Socle : schéma, routes, droits ; événements, séances, tarifs ; **rendez-vous récurrents et thèmes** ; **société par événement** ([`plan-e1.md`](plan-e1.md)) | préparer un événement                              |
| E2  | Jauge, places gardées, **page publique**, inscription gratuite, billets offerts, billet et QR code, e-mails et rappel                                        | ouvrir les inscriptions d'un événement **gratuit** |
| E3  | Scan, sans réseau compris, accès d'un soir, entrées sans billet et sorties ([`plan-e3.md`](plan-e3.md))                                                      | **tenir un événement gratuit de bout en bout**     |
| E4  | Paiement, **compte par événement**, codes promo, **prix dynamique**, mesure du parcours ([`plan-e4.md`](plan-e4.md))                                         | vendre, en essai interne                           |
| E5  | Remboursement, annulation, report, facture, bilan, export fiscal ([`plan-e5.md`](plan-e5.md))                                                                | **ouvrir au public payant**                        |
| E6  | **Cession et revente**                                                                                                                                       | **quitter Weezevent** pour un événement            |
| E7  | **File à débit contrôlé**, essai de charge                                                                                                                   | ouvrir une grosse vente                            |
| E8  | **Pass et packages à tiroirs**, composites, entités secondaires et tableau de bord des reversements, et les options qu'ils contiennent                       | **basculer une saison entière**                    |
| E9  | Le reste de la V2 : tables ([`plan-de-table.md`](plan-de-table.md)), liste d'attente, règles de rythme, campagnes                                            | être au niveau du marché                           |

L'ordre est voulu : un événement gratuit éprouve la jauge et la
porte **sans argent en jeu**. Rien ne se vend au public avant E5 : vendre sans savoir
rembourser ni justifier la recette n'est pas une étape acceptable.

**La sortie de Weezevent se fait événement par événement** : une vente commencée
là-bas s'y termine, et un pass vendu là-bas s'y utilise jusqu'au bout. Les pass se
basculent donc **au début d'une saison**. On commence par un petit événement, on compare le coût par
billet et la part d'acheteurs qui vont au bout, puis on élargit.

## 14. Les sources

Pages lues le 2026-12-17 :

- Weezevent : [billetterie](https://weezevent.com/fr/billetterie-en-ligne/),
  [contrôle d'accès](https://weezevent.com/fr/weezaccess/controle-acces/),
  [cashless](https://weezevent.com/fr/cashless/),
  [accréditations](https://weezevent.com/fr/gestion-accreditations/),
  [tarifs](https://weezevent.com/fr/tarifs/)
- Shotgun : [accueil](https://pro.shotgun.live/en), [lieux](https://pro.shotgun.live/en/venue)
- Eventbrite : [feuille de route, novembre 2026](https://www.eventbrite.co.uk/product-updates/roadmap-2026/)
- pretix : [fonctionnalités](https://pretix.eu/about/en/features), premier onglet seulement
- BOFIP : [BOI-TVA-DECLA-20-30-20-30](https://bofip.impots.gouv.fr/bofip/1054-PGP.html/identifiant=BOI-TVA-DECLA-20-30-20-30-20120912)
- Ministère de la Culture : [SIBIL](https://www.culture.gouv.fr/aides-demarches/aides-demarches-et-subventions/dispositifs-specifiques/sibil-systeme-d-information-billetterie)

Lues en extrait seulement :

- Cloudflare : [Waiting Room](https://developers.cloudflare.com/waiting-room/llms-full.txt), [réglages](https://developers.cloudflare.com/api/resources/waiting_rooms/methods/create)
- DGCCRF : [revente de billets](https://www.economie.gouv.fr/dgccrf/les-fiches-pratiques/revente-de-billets-de-spectacles-ou-de-competitions-sportives)
- Assemblée nationale : [question 86659, TVA des concerts](https://questions.assemblee-nationale.fr/dyn/14/questions/QANR5L14QE86659.pdf)
- Artcena : [taux de TVA](https://www.artcena.fr/precis-juridique/fiscalite/impots-commerciaux-tva/impot-sur-les-societes/tva-taux)
