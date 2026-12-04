import { Global, Module } from "@nestjs/common";

/**
 * **Le bloc `invoicing`** — émet les factures et les avoirs pour qui les
 * demande, sans métier propre : une seule suite de numéros par société
 * émettrice, quelle que soit l'application qui vend
 * (`documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 2).
 *
 * **Global**, comme `mail` et `legal-entities` : un bloc métier n'a le droit
 * d'importer que le canal (`invoicing/channels/`), jamais ce module ; la
 * racine de composition l'importe une fois, et les ports du canal se
 * résolvent partout.
 *
 * Vide aujourd'hui : ses portes (`context-boundaries`,
 * `prisma-model-ownership`, `journal-tracked`) sont armées avant le premier
 * fichier qui y entre.
 */
@Global()
@Module({})
export class InvoicingModule {}
