# Folie Event — le concept de la billetterie

> 📝 **Doc concept, 2026-12-17. Rien n'est bâti**, sauf le dossier vide
> `apps/lfd-api/src/folie-event/`. Demande de Hugo : une application de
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

Quatre personnes s'en servent :

| Qui           | Ce qu'il veut                                                                           |
| ------------- | --------------------------------------------------------------------------------------- |
| **Le client** | acheter en moins d'une minute sur son téléphone, retrouver son billet, pouvoir le céder |
| **L'équipe**  | ouvrir une vente seule, suivre les ventes, inviter, rembourser                          |
| **La porte**  | scanner vite, savoir pourquoi un billet est refusé, continuer si le réseau tombe        |
| **La compta** | des recettes justes par événement et par taux de TVA, et un état à montrer au fisc      |

## 2. Les mots

Chaque mot a un seul sens, dans le code comme à l'écran.

| Français   | Code         | Ce que c'est                                                                   |
| ---------- | ------------ | ------------------------------------------------------------------------------ |
| événement  | `event`      | ce qu'on annonce : un nom, une affiche, un lieu                                |
| séance     | `session`    | une date et une heure de cet événement ; un événement simple en a une          |
| jauge      | `capacity`   | le nombre de personnes admises à une séance, tous tarifs confondus             |
| tarif      | `ticketType` | « Prévente », « VIP », « Sur place » : un prix, un quota, une période de vente |
| commande   | `order`      | un achat, qui contient un ou plusieurs billets                                 |
| billet     | `ticket`     | le droit d'entrée d'**une** personne à **une** séance ; il porte le QR code    |
| invitation | `invitation` | un billet gratuit émis par l'équipe, au nom de quelqu'un                       |
| passage    | `admission`  | un scan à l'entrée, accepté ou refusé, avec sa raison                          |

⚠️ **À ne pas confondre avec le bloc `events`**, en production : lui range les
journées d'event de la boulangerie et leurs fiches de fonction
([`evenements/plan-evenements.md`](../evenements/plan-evenements.md)). Il ne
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
| **Société qui vend et compte qui encaisse**, choisis par événement (§ 4.9)     | V1    |
| Une ou plusieurs séances, chacune avec sa jauge                                | V1    |
| Tarifs : prix, quota, période de vente, nombre maximum par commande            | V1    |
| Publier, mettre en pause, reporter, annuler                                    | V1    |
| Dupliquer un événement passé                                                   | V1    |
| **Prix dynamique** : paliers et règles automatiques (§ 4.7)                    | V1    |
| Options : vestiaire, boisson, navette, parking, vendues avec un billet         | V2    |
| Tables et espaces VIP : une table, un nombre de places, un minimum, un acompte | V2    |
| Pass plusieurs séances, abonnement de saison                                   | V3    |
| Places numérotées sur un plan                                                  | V3    |

### 4.2 Vendre

| Fonction                                                                                                                       | Quand |
| ------------------------------------------------------------------------------------------------------------------------------ | ----- |
| Page publique de l'événement, pensée pour le téléphone, partageable ; **le billet en trois écrans** : choisir, payer, recevoir | V1    |
| **Prix affiché = prix payé** : tout frais éventuel est dans le prix dès la première page                                       | V1    |
| Achat **sans créer de compte** : un e-mail suffit, Apple Pay et Google Pay en premier                                          | V1    |
| Panier abandonné et paiement refusé : les places restent gardées, on peut réessayer sans tout ressaisir                        | V1    |
| **Mesure du parcours** : combien commencent, où ils s'arrêtent, sur quel téléphone                                             | V1    |
| Places gardées quelques minutes pendant le paiement, puis rendues                                                              | V1    |
| Un billet par personne, nominatif si l'événement le demande                                                                    | V1    |
| Codes promo et tarifs cachés, ouverts par un lien ou un code                                                                   | V1    |
| Invitations, une par une ou par liste                                                                                          | V1    |
| **Liste d'attente** : une place se libère, le premier inscrit reçoit une offre limitée dans le temps                           | V2    |
| **File à débit contrôlé** pour les gros départs : rang et temps estimé affichés (§ 11)                                         | V1    |
| Liens par ambassadeur ou partenaire, pour savoir qui fait vendre                                                               | V2    |
| Vente intégrée à un autre site                                                                                                 | V3    |
| Payer à plusieurs, chacun sa part                                                                                              | V3    |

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
| Sorties et retours, zones (VIP, backstage)                                               | V2    |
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

### 4.9 La société et l'encaissement

Demandé par Hugo le 2026-12-17 : chaque événement dit **qui vend** et **où
arrive l'argent**.

| Événement (exemple) | Société qui vend        | Compte d'encaissement   |
| ------------------- | ----------------------- | ----------------------- |
| Soirée Folie Coffee | La Folie Coffee         | Stripe Folie Coffee     |
| Concert aux Arcs    | La Folie Douce Les Arcs | CB Folie Douce Les Arcs |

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
- Une commande ne porte que sur un événement, donc sur une seule société.

### 4.10 Ce qu'on ne fait pas

- **Pas de place de marché.** On ne vend pas les billets d'organisateurs tiers :
  garder puis reverser l'argent des autres est un autre métier, réglementé. Les
  sociétés de la maison n'en relèvent pas : chacune encaisse directement sur son compte.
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
| 12  | Ajoute-t-on un Redis pour BullMQ ?                                           | Trancher au lot E5, après avoir regardé si la boîte d'envoi suffit (§ 11)                                                                         |

---

# Partie 2 — La technique

## 7. La place du bloc

La même forme que la Folie Shop
([`folie-shop/plan-catalogue.md`](../folie-shop/plan-catalogue.md), § 2) : dans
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
- **Place gardée** : elle expire. Un paiement qui arrive après l'expiration
  reprend une place s'il en reste ; sinon il est remboursé et le client prévenu.
- **Billet** : `valid → used`, `valid → cancelled`, `valid → transferred`. Une
  cession émet un **nouveau** billet et tue l'ancien. Rien ne s'efface.
- **Émission** : elle est idempotente ; un webhook rejoué n'émet pas deux billets.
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
voient pas. Une copie peut alors entrer une fois par porte ; le doublon est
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

### BullMQ, pour le travail de fond

Demandé par Hugo le 2026-12-17. Rembourser 2 000 personnes, émettre ou envoyer
2 000 billets : personne n'attend à l'écran, mais il faut un débit contrôlé, des
reprises et un suivi. C'est le rôle de **BullMQ**, une file de tâches.

| File                     | Où                      | Ce qu'elle règle                                          |
| ------------------------ | ----------------------- | --------------------------------------------------------- |
| **L'entrée** (ci-dessus) | passerelle, avant l'API | combien de personnes achètent en même temps               |
| **Le travail de fond**   | BullMQ, derrière l'API  | combien de remboursements ou d'envois partent par seconde |

BullMQ ne remplace pas la file d'entrée : pour y mettre un client, l'API devrait
déjà avoir reçu sa requête, donc la charge.

⚠️ **Il demande un Redis, et nous n'en avons pas** (vérifié le 2026-12-17) : un
service de plus à choisir, payer et surveiller. À savoir avant de l'installer :

- L'API a déjà une boîte d'envoi durable (`src/platform/outbox/`), qui garde un fait
  dans la même transaction que l'état et réessaie. BullMQ vient **après** elle : le
  fait est écrit en base, son abonné crée la tâche. Créer la tâche directement
  perdrait un remboursement si Redis tombe au mauvais moment.
- Une tâche peut tourner deux fois. Chaque tâche porte donc une clé, et
  rembourser ou émettre deux fois le même billet reste sans effet.
- La base reste la vérité : perdre Redis fait perdre du temps, pas de l'argent.
- **À comparer d'abord** : régler le débit dans la boîte d'envoi suffit peut-être,
  sans Redis. Le choix se fait au plan du lot E5, le premier qui en a besoin.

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

« Extrait » : lu dans un résultat de recherche, la page elle-même refusant la
lecture automatique. Les droits d'auteur (SACEM) et la taxe sur les spectacles
n'ont pas été étudiés. S'y ajoutent nos règles : accessibilité, registre RGPD,
et accord du client avant toute campagne.

## 13. Les lots proposés

| Lot | Contenu                                                                                            | On peut alors…                          |
| --- | -------------------------------------------------------------------------------------------------- | --------------------------------------- |
| E1  | Socle : schéma, routes, droits ; événements, séances, tarifs ; **société et compte par événement** | préparer un événement                   |
| E2  | Jauge, places gardées, commande, invitations, billet et QR code                                    | tenir un événement **gratuit** invité   |
| E3  | Scan, sans réseau compris, accès d'un soir                                                         | faire entrer, en vrai                   |
| E4  | Page publique, paiement, e-mails, codes promo, **prix dynamique**, mesure du parcours              | vendre, en essai interne                |
| E5  | Remboursement, annulation, report, facture, bilan, export fiscal                                   | **ouvrir au public payant**             |
| E6  | **Cession et revente**                                                                             | **quitter Weezevent** pour un événement |
| E7  | **File à débit contrôlé**, essai de charge                                                         | ouvrir une grosse vente                 |
| E8  | V2 : options, tables, liste d'attente, règles de rythme, campagnes                                 | être au niveau du marché                |

L'ordre est voulu : un événement gratuit sur invitation éprouve la jauge et la
porte **sans argent en jeu**. Rien ne se vend au public avant E5 : vendre sans savoir
rembourser ni justifier la recette n'est pas une étape acceptable.

**La sortie de Weezevent se fait événement par événement** : une vente commencée
là-bas s'y termine. On commence par un petit événement, on compare le coût par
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
