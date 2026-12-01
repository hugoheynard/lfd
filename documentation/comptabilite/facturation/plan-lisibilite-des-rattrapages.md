# Plan — un rattrapage se lit sur la fiche, les bons et la facture

> 📝 **Plan** (écrit le 2026-12-01, demandé par Hugo : « la page de détail
> commande ne reflète pas la situation de rattrapage », et les BL « pour la
> compréhension du client dans le dossier de facturation »). Aucun montant ne
> change, aucune migration : il expose et imprime ce qui est déjà rangé.
> Hors des quatre cas de `vitruve` (CLAUDE.md, § 9 bis).

## Partie 1 — En simple

Un rattrapage (« Corriger le livré », « Un article en plus », « Un article
remplacé ») crée une **version rectifiée** du bon de la commande d'origine
et, pour les deux derniers, une **commande de complément** née livrée. Ni la
fiche commande du back-office, ni le bon que le client reçoit ne le disent
clairement.

| Où                                  | Aujourd'hui                                                                                                                       | Après                                                                                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fiche d'un **complément** (ORD-101) | une commande ordinaire : avancement fournil → tournée, « Retirée le 28 nov., 00:00 », « Livraison par coursier »                  | une carte **« Rattrapage »** en tête : complément de ORD-48 (lien), le geste, les paires, le prix choisi, la remise, le motif, qui a proposé et validé |
| Fiche de la commande **d'origine**  | rien                                                                                                                              | la même carte, à l'envers : les rattrapages faits sur elle, avec leurs liens                                                                           |
| **Bon** d'un complément             | « En remplacement de … » en bas de page (remplacement) ; **rien** (article en plus)                                               | en tête : « Complément de la commande ORD-48 du 28 novembre, livré avec elle, ajouté après coup. »                                                     |
| **Bon** d'origine rectifié          | « Non livré : … — remplacée par … (BL …) » en bas de page                                                                         | en tête : « Bon rectifié le 30 novembre : il remplace la version précédente. »                                                                         |
| **Facture du mois**                 | lignes d'un complément de remplacement à part, avec « Remplacement de … » ; un « article en plus » se fond dans les autres lignes | toute ligne de complément à part, avec « Complément de ORD-48 » sous elle                                                                              |

Le **motif interne** (« Article remplacé non saisi », « Autre — … ») ne
s'imprime jamais pour le client : c'est un mot de l'équipe. La fiche du
back-office le montre.

## Partie 2 — Technique (vérifié le 2026-12-01)

### Ce qui existe

- Le lien du complément : `order_supplement` (`kind`, `origin_order_id`,
  `proposal_id`, `reason`, `recorded_*`) et ses paires
  `order_supplement_replaced` ; lus par `OrderSubstitutionsReader`
  (`orders/supplement/`), qui sert déjà les mentions des bons.
- La correction : `delivery_note_correction` (`proposal_id`, `reason`,
  `recorded_*`) ; la version figée du bon (`delivery_note_version`, cause
  `corrected_after_handover`).
- La proposition validée (`accounting_adjustment_proposal` : auteur,
  validateur, dates) ; la trace (`accounting_adjustment`).
- Les mentions du bon : `undeliveredSentence`
  (`delivery-notes/domain/services/delivery-note-pdf-undelivered.ts`) —
  « Non livré », « En remplacement de », la remise de plafond.
- La facture : `FrozenInvoiceOrder.substitution` et la clé de regroupement
  par complément (`invoice-lines.ts`), posées pour le seul remplacement.

### Ce qui change

1. **Une lecture nommée** « les rattrapages d'une commande », publiée par
   le propriétaire de chaque table (CLAUDE.md, § 3 : « le propriétaire parle
   de ce qui est à lui ») et composée par une requête de la fiche
   commande : pour un complément, son origine, son geste, ses paires, le
   prix choisi (dans la proposition), la remise de plafond, le motif,
   l'auteur et le validateur ; pour une origine, ses compléments et ses
   corrections. Les noms des personnes se lisent comme les autres vues du
   staff (annuaire, par identifiant).
2. **La fiche commande** (back-office) : une carte « Rattrapage ». Sur un
   complément, l'avancement se réduit à « Ajoutée après coup le …, livrée
   avec la commande ORD-48 » ; le retrait dit le jour sans heure ;
   l'acheminement dit « Avec la commande ORD-48 ».
3. **Le bon** : une mention en tête, sous l'en-tête, pour un complément
   (les deux gestes) et pour un bon d'origine rectifié (version ≥ 2 née d'une
   correction). Figée dans la version du bon comme les autres mentions
   (champs facultatifs : les versions déjà figées se relisent).
4. **La facture du mois** : la clé de regroupement et la phrase sous les
   lignes s'étendent au complément « article en plus » (« Complément de
   ORD-48 ») ; le Factur-X la cite en BT-127. Aucun montant ne bouge.

### Lots

| Lot | Contenu                                                                                      | Touche        |
| --- | -------------------------------------------------------------------------------------------- | ------------- |
| L1  | La lecture nommée, la requête de la fiche, le contrat ; les mentions du bon et de la facture | API, contrats |
| L2  | La carte « Rattrapage » et la fiche d'un complément                                          | back-office   |
| L3  | La doc d'état (`le-pointage-et-les-rattrapages.md`) ; ce plan retiré                         | doc           |
