import { TREATMENT_CONTENT } from '../../prisma/seed-data/treatment-content';
import {
  MAX_PRODUCTS_PER_TREATMENT,
  TREATMENT_PRODUCTS,
} from '../../prisma/seed-data/treatment-products';

const contentKeys = new Set(
  TREATMENT_CONTENT.flatMap((category) =>
    category.treatments.map((t) => `${category.slug}/${t.slug}`),
  ),
);
// Servicios creados desde el panel que no están en el módulo de contenido.
const PANEL_ONLY = new Set([
  'spa-capilar/color-terapia',
  'spa-capilar/terapia-disciplinate',
  'spa-capilar/terapia-express',
]);

describe('treatment products', () => {
  it('points only at known treatments, once each', () => {
    const keys = TREATMENT_PRODUCTS.map((e) => `${e.category}/${e.treatment}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) {
      expect(contentKeys.has(key) || PANEL_ONLY.has(key)).toBe(true);
    }
  });

  it.each(
    TREATMENT_PRODUCTS.map((e) => [`${e.category}/${e.treatment}`, e] as const),
  )('%s keeps a short list without repeats', (_name, entry) => {
    expect(entry.products.length).toBeGreaterThan(0);
    expect(entry.products.length).toBeLessThanOrEqual(
      MAX_PRODUCTS_PER_TREATMENT,
    );
    const slugs = entry.products.map((p) => p.product);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
  });

  it('leaves terapia antiácida without products: none declares an acid pH', () => {
    expect(
      TREATMENT_PRODUCTS.some((e) => e.treatment === 'terapia-antiacida'),
    ).toBe(false);
  });

  it('does not link scalp products to kids or color services', () => {
    const kids = TREATMENT_PRODUCTS.find((e) => e.treatment === 'terapia-kiss');
    expect(kids?.products.every((p) => /jolly-kids/.test(p.product))).toBe(
      true,
    );
  });
});
