# La TVA des articles offerts

> 📋 **Note de réflexion, à faire valider par le comptable** (Hugo, 2026-12-25). Ce n'est pas un
> avis fiscal : elle dit ce que les textes lus disent, ce qu'on en déduit, et ce qui reste ouvert.

# Partie 1 — En simple

Le cas : une bouteille de cidre (20 %) offerte par galette achetée (5,5 %), aux 500 premières
commandes.

```mermaid
flowchart TD
  A["Bouteille offerte"] --> B{"Vrai cadeau, ou payé<br/>dans le prix de la galette ?"}
  B -->|"vrai cadeau"| C{"73 € TTC par client<br/>et par an dépassés ?"}
  B -->|"payé avec la galette"| D["Prix à répartir<br/>entre 5,5 % et 20 %"]
  C -->|"non"| E["TVA d'achat récupérée,<br/>rien à payer dessus"]
  C -->|"oui"| F["TVA d'achat<br/>non récupérable"]
```

**Notre lecture** : un vrai cadeau, sous le seuil pour presque tous les particuliers. **Le premier
embranchement n'est pas tranché** par les textes trouvés.

- Pour le cadeau : la galette a le même prix avec ou sans cidre, et l'offre s'arrête à 500
  commandes.
- Contre : la bouteille n'est donnée qu'à qui achète une galette.

**Un pro peut dépasser le seuil** : à 5 € l'achat (prix inventé), 15 bouteilles font 75 €.

## La question à envoyer

> Nous offrons une bouteille de cidre (TVA 20 %) par galette achetée (TVA 5,5 %), sur les 500
> premières commandes. La galette garde le même prix sans l'offre. Pouvons-nous traiter la
> bouteille comme un cadeau de très faible valeur, sans ventiler le prix de la galette ? Et comment
> suivre le seuil de 73 € par client et par an, notamment pour les professionnels ?

**Réponse du comptable** : attendue.

# Partie 2 — Les textes

Lus le 2026-12-25.

| Point                   | Ce que dit le texte                                                                            | Source                                                                                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Règle                   | la TVA d'un bien donné n'est pas déductible, même dans l'intérêt de l'entreprise               | [BOI-TVA-DED-30-30-50](https://bofip.impots.gouv.fr/bofip/1196-PGP.html), § 1 et 40                                                                       |
| Exception               | elle le reste pour un bien de très faible valeur, par objet, par an et par bénéficiaire        | même page, § 80 et 90                                                                                                                                     |
| Valeur retenue          | prix d'achat ou de revient, frais de distribution compris ; les cadeaux de l'année se cumulent | même page, § 100                                                                                                                                          |
| Seuil                   | 73 € TTC                                                                                       | [LégiFiscal](https://www.legifiscal.fr/tva/tva-regles-declarations/tva-recuperable-cadeaux.html) ; l'article 28-00 A de l'annexe IV du CGI n'a pas été lu |
| Ventes avec primes      | la « treize à la douzaine » échappe à la règle, pour des articles **identiques** à ceux vendus | même page du BOFiP, § 120                                                                                                                                 |
| Prix unique à deux taux | à ventiler, sous peine du taux le plus élevé sur le tout                                       | [BOI-TVA-BASE-10-10-10](https://bofip.impots.gouv.fr/doctrine/BOI-TVA-BASE-10-10-10), § 470                                                               |

**Déduit, pas écrit dans un texte** : le cidre n'étant pas une galette, la tolérance du § 120 ne
semble pas le couvrir ; et une bouteille réellement donnée, à 0 €, ne semble pas relever du § 470.

**Pas vérifié** : la doctrine des offres composites (articles 257 ter et 278-0 du CGI) sur ce cas,
la jurisprudence, et les règles propres à l'alcool.

## Ce que l'application fait, et ne fait pas

- La ligne offerte vaut 0 € et ne porte aucune TVA. Aucun prix de galette n'est ventilé.
- Une offre a un maximum de cadeaux pour toute l'opération, **pas par client** : le cumul annuel
  d'un client n'est suivi nulle part.
- Marquer la valeur sur le reçu et la facture
  ([`plan-une-seule-bouteille.md`](plan-une-seule-bouteille.md)) la rend visible, sans rien changer
  à l'impôt.

## Selon la réponse

- **Cadeau** : rien à changer pour les particuliers. Pour les pros, un maximum par client et par
  an, ou une offre fermée aux pros.
- **Prix à ventiler** : la galette vendue avec une bouteille porterait deux taux. C'est un autre
  chantier, sur le calcul de la commande, et l'offre se suspend en attendant.
