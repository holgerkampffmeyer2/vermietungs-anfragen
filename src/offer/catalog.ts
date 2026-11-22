import { readFileSync } from "node:fs";

export interface CatalogProduct {
  slug: string;
  title: string;
  price: string;
  priceValue: number;
  category?: string;
  features?: string[];
}

export function loadCatalog(path: string): CatalogProduct[] {
  const feed = JSON.parse(readFileSync(path, "utf8")) as { products: CatalogProduct[] };
  return feed.products;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9äöüß]+/g, " ").trim();
}

export function findProduct(catalog: CatalogProduct[], text: string): CatalogProduct | undefined {
  const needle = normalize(text);
  return catalog
    .filter((product) => {
      const title = normalize(product.title);
      return needle.includes(title) || title.includes(needle) || needle.includes(normalize(product.slug));
    })
    .sort((a, b) => {
      const exactA = normalize(a.title) === needle ? 1 : 0;
      const exactB = normalize(b.title) === needle ? 1 : 0;
      return exactB - exactA || normalize(b.title).length - normalize(a.title).length;
    })[0];
}
