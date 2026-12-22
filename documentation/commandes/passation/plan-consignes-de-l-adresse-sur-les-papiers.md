# Plan — les consignes de l'adresse sur la fiche de commande et le BL

> **État : bâti** — L1 et L2 au commit `01d0ad18df`, L3 au commit qui suit.
> Décidé par Hugo le 2026-12-20 : **figer à la passation** ; la note de
> l'adresse **toujours** imprimée ; la procédure de livraison **selon un
> réglage du dossier de prod** (« Imprimer la procédure de livraison », éteint
> par défaut). Les réponses du § 4 sont celles du plan. L3 demande une
> migration additive (`20261228100000_les_consignes_de_l_adresse_au_dossier`) :
> le dossier fige ses fiches en colonnes.

## 1. En deux mots

Une adresse de livraison porte deux consignes que le livreur lit déjà sur sa
tournée, mais qu'aucun papier n'imprime :

- **la note de l'adresse** — `addresses.delivery_specs.note` (« sonner au 2,
  porte du fond ») ;
- **la procédure de livraison** — `delivery_procedures` / `delivery_procedure_steps`,
  une liste ordonnée d'étapes (titre, texte, photo facultative).

Le plan les **copie dans la commande au moment où elle est passée**, à côté du
contact et de la signature qui y sont déjà figés, puis les imprime :

```mermaid
flowchart LR
  A[Adresse du carnet<br/>note + procédure] -->|lue à la passation| B[Commande<br/>fulfillment figé]
  B --> C[Fiche de commande<br/>note d'adresse]
  B --> D[BL client / transporteur<br/>note d'adresse]
  B --> E[Dossier de prod<br/>fiches + BL]
  R[Réglage du dossier<br/>« imprimer la procédure »] --> E
```

Une procédure corrigée après la commande ne change pas le papier de cette
commande : c'est le prix de papiers identiques d'un tirage à l'autre (les
fiches sont archivées par révision, `order-sheet-archive.service.ts`). Les
commandes passées avant le déploiement n'ont rien de figé et n'impriment rien
de neuf. L'écran de tournée, lui, continue de lire la version du jour.

## 2. Ce qui existe (ouvert le 2026-12-20)

| Fait                                                                                                                                                       | Où                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Le contact et la signature sont lus sur l'adresse à la passation et figés avec leur provenance dans `orders.fulfillment` (JSON)                            | `domain/ports/delivery-defaults.reader.ts`, `infrastructure/prisma-delivery-defaults.reader.ts`, `domain/services/agreed-fulfillment.ts` |
| Deux appelants composent l'acheminement : la passation et la saisie staff                                                                                  | `application/services/order-composition.service.ts`, `order-drafting.service.ts`                                                         |
| Un avenant ne recalcule pas l'acheminement : il relit `fulfillment` et le réécrit tel quel                                                                 | `revision/infrastructure/revisable-order.row.ts:286`, `prisma-order-revision.repository.ts:148`                                          |
| La fiche de commande imprime la note de commande, toutes audiences (`client`, `staff`, `atelier`)                                                          | `domain/services/order-sheet.ts:263`, `order-sheet-pdf.ts:369`                                                                           |
| Le BL imprime la note de commande (`noteRemark`), client et transporteur                                                                                   | `delivery-notes/domain/services/delivery-note-pdf-parts.ts:153`                                                                          |
| Le dossier de prod dessine ses fiches depuis `OrderSheetDetails` (canal `production/channels/commerce/`), et ses BL par un dessin que le commerce lui rend | `production/channels/commerce/day-orders.reader.ts:131`, `planned-delivery-notes.reader.ts`                                              |
| Les réglages d'affichage du dossier vivent dans `ProductionDisplayView`                                                                                    | `packages/contracts/backoffice/src/production-settings.ts`                                                                               |
| L'écran de tournée lit la note et la procédure **du jour**                                                                                                 | `infrastructure/delivery-run-sheet.query.ts` (`addressBookOf`)                                                                           |

## 3. Les lots

**L1 — figer à la passation (API, commerce).**
`DeliveryDefaults` gagne `addressNote: string` et
`procedure: readonly { title: string; body: string }[]`, lus dans la même
requête que les consignes (le mur `companyId` reste dans le `where`).
`agreeFulfillment` les recopie tels quels, sans provenance : personne ne les
choisit à la passation. `OrderFulfillment` (contrat) les déclare
**facultatifs** : une commande ancienne ne les porte pas et se relit sans
eux. Aucune migration : `orders.fulfillment` est déjà un JSON. Les photos ne
sont pas figées : le papier n'imprime que le texte.

**L2 — les papiers du commerce.** La fiche de commande (trois audiences) et le
BL (client et transporteur) impriment la **note de l'adresse** sous un titre
« CONSIGNES DE L'ADRESSE », après la note de commande. Rien quand elle est
vide. Le BL change de contenu : les BL déjà émis gardent leur version (ils sont
versionnés) ; seuls les tirages de commandes passées après L1 la portent.

**L3 — le dossier de prod.** `OrderSheetDetails` gagne `addressNote` et
`procedure` (le commerce les lit sur la commande). Un réglage
`dossierDeliveryProcedure: boolean` (défaut `false`) dans
`ProductionDisplayView`, à l'écran « Contenu du dossier ». Coché, les fiches et
les BL du dossier impriment les étapes (« 1. Titre — texte ») ; la note de
l'adresse y est toujours.

## 4. Ce que le plan ne décide pas — à trancher par Hugo

1. **La procédure hors du dossier.** Le réglage vit dans le dossier de prod :
   le plan ne l'imprime donc que **dans le dossier**. Une fiche ou un BL
   téléchargé à l'unité au back-office n'imprime que la note de l'adresse.
   À élargir ?
2. **La note de l'adresse sur les exemplaires du client** (fiche client, BL
   client) : le plan les imprime (« systématiquement »). Elle est écrite par le
   client ou l'équipe et peut porter un code d'accès — c'est l'adresse du
   client lui-même.
3. **Les photos** de la procédure ne s'impriment pas.

## 5. Vérification

Tests aux trois niveaux : `agreeFulfillment` (recopie), le lecteur Prisma (e2e :
mur, adresse sans procédure, adresse dictée → rien), les rendus PDF (texte
présent / absent selon le réglage), l'e2e de passation (la commande relue porte
les consignes), et une commande sans les champs qui se relit.
