# La bibliothèque d'achat — véhicules et bacs candidats, scénarios, tableau croisé

> ✅ **Plan bâti** : B1 à B5 bâtis (2026-09-30 / 2026-10-01), B6 (« ajouter à la flotte », « mettre en service ») bâti le 2026-12-18. Relu contre le code le 2026-10-07 : les bacs candidats se mesurent au millimètre depuis le 2026-10-06 (`1524cb8c5`), le véhicule candidat reste en centimètres. Suite de
> [`geometrie-du-plancher.md`](geometrie-du-plancher.md) : l'assistant
> d'achat (G1-G3) calcule, mais tout se ressaisit à chaque ouverture.
>
> Hugo : « il faudrait que je puisse avoir une librairie de véhicules fictifs,
> de boîtes fictives, avec éventuellement références, lien d'achat, prix… on a
> de quoi faire tourner des scénarios différents, même en fonction des
> véhicules choisis, demander quelles boîtes ont le meilleur ratio
> d'occupation ».
>
> Tranché le même jour : **droit du simulateur** (Q1), **prix HT** (Q2), le
> **véhicule a un prix aussi**, et le **coût par litre est optionnel** (Q3).

## 1. Décisions

### B-D1 — Des candidats, jamais mêlés au réel

Deux tables neuves, **séparées** de la flotte (`delivery_vehicle`) et des types
de bacs (`delivery_bin_type`) :

- un **véhicule candidat** n'apparaît jamais dans « Planifier », les tournées ou
  le chargement ;
- un **format candidat** n'apparaît jamais au colisage ni dans les contenances.

Un statut « fictif » sur les tables réelles obligerait **chaque** lecture de la
flotte et des bacs à filtrer — cinq adaptateurs de `delivery/infrastructure/`
les lisaient le 2026-09-30 ; six les interrogent directement au 2026-10-07
(`prisma-composition-prerequisites.readers.ts` s'y est ajouté le
2026-10-03). Le jour où
une seule l'oublie, le calculateur propose une tournée à une camionnette qui
n'existe pas. Des tables distinctes rendent l'erreur **inexprimable** plutôt
qu'interdite.

```mermaid
erDiagram
  PURCHASE_VEHICLE_CANDIDATE {
    string id
    string name
    int cargoLengthCm
    int cargoWidthCm
    int cargoHeightCm
    int wheelArchLengthCm "nullable"
    int wheelArchProtrusionCm "nullable"
    int wheelArchFromBackCm "nullable"
    int wheelArchHeightCm "nullable"
    string reference "nullable"
    string purchaseUrl "nullable, https"
    int priceCentsExclVat "nullable"
    datetime archivedAt "nullable"
  }
  PURCHASE_BIN_CANDIDATE {
    string id
    string name
    int outerLengthMm
    int outerWidthMm
    int outerHeightMm
    int innerLengthMm
    int innerWidthMm
    int innerHeightMm
    int maxStack
    bool isotherm
    string supplier "nullable"
    string reference "nullable"
    string purchaseUrl "nullable, https"
    int unitPriceCentsExclVat "nullable"
    datetime archivedAt "nullable"
  }
  PURCHASE_SCENARIO {
    string id
    string name
    json content "selection (ids + gapCm) et affichage"
    datetime archivedAt "nullable"
  }
  PURCHASE_SCENARIO }o--o{ PURCHASE_VEHICLE_CANDIDATE : "cite"
  PURCHASE_SCENARIO }o--o{ PURCHASE_BIN_CANDIDATE : "cite"
  PURCHASE_SCENARIO }o--o{ DELIVERY_VEHICLE : "peut citer le réel"
  PURCHASE_SCENARIO }o--o{ DELIVERY_BIN_TYPE : "peut citer le réel"
```

Le diagramme suit `apps/lfd-api/prisma/schema/delivery.prisma` (relu le
2026-10-07). Les bacs candidats se mesurent en **millimètres** depuis
`1524cb8c5` (migration `20261007120000_les_bacs_candidats_au_millimetre`) ;
leurs six anciennes colonnes `*_cm` restent en base, nullables, ni écrites ni
lues. Le véhicule candidat reste en centimètres, comme la flotte. Un scénario
range sa sélection et son affichage dans `content` ; le jeu entre bacs
(`gapCm`) y reste en centimètres.

Tables dans le schéma `delivery` (corrigé le 2026-10-01 : ce texte disait
`production`, d'avant le déménagement du 2026-09-30,
[`architecture-isolation-livraison.md`](../architecture/architecture-isolation-livraison.md)). Jamais supprimées : **archivées**, comme les types de bacs.
Les dimensions passent par les value objects déjà écrits : `CargoFloor`,
`WheelArches` (en cm), `BinTypeDimensions` (en mm, la seule mesure de bac
depuis le 2026-10-06 : le value object `BinDimensions`, au centimètre, est
retiré par `1524cb8c5`), `BinFormat`. Aucune règle n'est redoublée. Le
contrat garde le nom `BinDimensions` pour la même forme en millimètres
(`packages/contracts/backoffice/src/delivery-bins.ts`).

### B-D2 — Un candidat acheté devient réel en un geste

« **Ajouter à la flotte** » (véhicule) et « **Mettre en service** » (format)
recopient les dimensions dans une création ordinaire du réel : les commandes
existantes `AddVehicleCommand` / `AddBinTypeCommand`, avec leurs refus et leur journal.
Le candidat reste dans la bibliothèque, marqué « acheté le … » : c'est
l'historique de la décision.

Une **copie**, pas un lien : si le vrai véhicule mesuré diffère du catalogue, on
corrige la flotte ; le candidat garde ce qu'on croyait en l'achetant.

### B-D3 — Le prix : des centimes HT, indicatifs

- `…CentsExclVat` : entier ≥ 0, facultatif. Jamais de flottant, jamais de TVA
  calculée. Un prix de catalogue n'est pas une facture.
- Aucun prix ne quitte cette bibliothèque : ni commande, ni comptabilité, ni
  journal de l'argent ne le lisent.
- Le lien d'achat est une URL **https** : c'est un lien qu'on ouvre depuis le
  back-office ; un `javascript:` ou un `http:` se refuse au domaine.

### B-D4 — Le tableau croisé

Une **lecture** : `POST admin/delivery/purchase-assistant/table`, corps =
une sélection (véhicules et formats, candidats ou réels, jeu entre bacs).
Chaque case appelle la stratégie A de G2 (`maximize-format`) : 10 véhicules
× 10 formats = 100 calculs purs, sans base. Bornes : 10 × 10.

```mermaid
flowchart LR
  S["Scénario<br/>ou sélection à l'écran"] --> Q["POST …/tableau"]
  Q --> L["relit candidats et réels<br/>(archivés refusés en les nommant)"]
  L --> M["pour chaque véhicule × format<br/>maximize-format (G2)"]
  M --> T["tableau<br/>une ligne par véhicule"]
  T --> V1["taux d'occupation"]
  T --> V2["volume utile"]
  T --> V3["coût d'équipement<br/>bacs × prix unitaire"]
  T --> V4["coût par litre utile<br/>(optionnel)"]
```

Par case : bacs (au sol × étages), volume utile, **taux d'occupation**
(volume utile ÷ volume du véhicule), et si les prix sont connus :

- **coût d'équipement** = nombre de bacs × prix unitaire HT du format ;
- **coût total** = prix du véhicule + coût d'équipement ;
- **coût par litre utile** = coût total ÷ litres utiles — **affiché seulement si
  on le demande** (Q3), et seulement quand les deux prix sont connus. Un prix
  manquant rend la case « prix inconnu », jamais zéro.

L'écran choisit le critère (occupation, volume, coût par litre) et met en avant
la meilleure case **de chaque ligne** : « pour ce véhicule, quel bac ? ». Une
seconde lecture, la meilleure **ligne**, répond à « quel véhicule ? ».

Le prix d'un véhicule entre dans le coût par litre (Q3) : c'est ce qui compare
deux camionnettes entre elles, pas seulement deux bacs.

### B-D5 — Les scénarios enregistrés

Même forme que les scénarios du simulateur de tournée
(`delivery_simulation_scenario`) : un nom, une sélection en JSON **revalidée à
chaque relecture**, l'auteur figé, archivable. Un scénario **cite** des
identifiants, il ne copie pas les cotes : on le relance sur les valeurs
d'aujourd'hui. Un élément archivé, retiré ou disparu depuis **n'empêche pas
d'ouvrir** le scénario : la relecture le nomme dans `issues` (« le format
« Caisse Dupont 50 » a été archivé — retirez-le du scénario »), l'écran le
décoche et propose de le retirer ; c'est le tableau (B2) qui le refuse en 409
si on le relance tel quel. Jamais de 500. _(Précisé au bâti, 2026-10-01 : la
v1 disait « se nomme dans le refus », ce qui aurait empêché de corriger.)_

### B-D6 — Les droits

Ceux du simulateur (Q1), sans droit neuf :

| Geste                                                    | Droit                                                                                                                   |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Lire la bibliothèque, les scénarios, calculer le tableau | `delivery_rounds:read`                                                                                                  |
| Créer, modifier, archiver un candidat ou un scénario     | `delivery_rounds:write`                                                                                                 |
| « Ajouter à la flotte », « Mettre en service »           | **en plus**, le droit de la commande réelle (véhicules, types de bacs) — un droit de simulateur ne crée pas un véhicule |

## 2. Les lots

| Lot                                | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                     | Qui                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| **B1** ✅ 2026-09-30 (`19a1eb59e`) | Candidats : migration additive (2 tables), agrégats, CRUD + archivage, contrats, e2e (mur de droits, refus d'URL, prix négatif)                                                                                                                                                                                                                                                                                                             | `batisseur`           |
| **B2** ✅ 2026-09-30 (`27906ae72`) | Tableau croisé : query, bornes 10 × 10, coûts, e2e — coût par litre arrondi au centime le plus proche (moitié vers le haut), meilleures cases calculées au serveur, un véhicule retiré de la flotte refusé comme un archivé ; 10 × 10 en 35 ms au bâti (e2e, requête entière, au centimètre : d'avant la bascule au millimètre du 2026-10-06 ; l'audit du 2026-10-07 relève 14 à 22 ms en calcul pur)                                       | `batisseur`           |
| **B3** ✅ 2026-10-01 (`58050a1c6`) | Scénarios : table `delivery.delivery_purchase_scenario`, enregistrer / relire (éléments invalides nommés, pas refusés) / remplacer / archiver, écran dans l'onglet Tableau, e2e                                                                                                                                                                                                                                                             | `batisseur`           |
| **B4** ✅ 2026-09-30 (`d74c7a8c3`) | Écran « Bibliothèque » (onglet de l'assistant) : listes, fiches, lien d'achat, prix HT                                                                                                                                                                                                                                                                                                                                                      | `pablo`               |
| **B5** ✅ 2026-09-30 (`d74c7a8c3`) | Écran « Tableau » : sélection, critère, mise en avant, coût par litre à la demande ; enregistrer un scénario (venu avec B3, `58050a1c6`)                                                                                                                                                                                                                                                                                                    | `pablo`               |
| **B6** ✅ 2026-12-18               | « Ajouter à la flotte », « Mettre en service » : migration additive `20261226150000_l_achat_d_un_candidat` (`purchased_at` + id du réel, CHECK les deux ou aucun, sans clé étrangère), `markPurchased` sur l'agrégat (refuse archivé, déjà acheté), création du réel par la même construction que l'ajout direct, `@RequireAlsoPermission("delivery_settings:write")`, formulaires du réel pré-remplis, e2e `delivery-purchase-acquisition` | `batisseur` + `pablo` |

B1 → B2 → B5 donnent le tableau ; B3 et B6 viennent ensuite.

## 3. Questions ouvertes

| #        | Question                                                                                              | Proposé                                                                               |
| -------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **B-Q1** | La **charge utile** (kg) du véhicule candidat : on la saisit dès maintenant ?                         | Saisie et affichée, lue par aucun calcul — aucun poids par produit n'existe.          |
| **B-Q2** | Un format **conditionné par lot** (vendu par 10) : prix du lot ou prix unitaire ?                     | Prix unitaire seulement ; le lot est une note.                                        |
| **B-Q3** | Le **tableau** sur les véhicules réels : afficher ce que coûterait de ré-équiper la flotte actuelle ? | Oui : un réel sans prix donne « prix inconnu », son équipement se calcule quand même. |

## 4. Ce que ce plan n'a pas vérifié

- Le coût de 100 calculs par requête : la programmation dynamique de G2
  avance au **millimètre** depuis le 2026-10-06
  (`delivery/domain/services/floor/maximize-format.ts:151-153`), soit
  O(longueur en mm × 2) par case — ~6 000 pas pour une camionnette de 3 m,
  dix fois les ~600 du centimètre. Mesuré au bâti, au centimètre : 35 ms en
  e2e pour 10 × 10 ; relevé par l'audit du 2026-10-07, au millimètre : 14 à
  22 ms en calcul pur. L'e2e imprime sa mesure à chaque passage, bornée à
  5 s (`apps/lfd-api/test/delivery-purchase-table.e2e-spec.ts:159-168`).
- Le rendu du tableau 10 × 10 sur téléphone : à regarder à l'écran.
