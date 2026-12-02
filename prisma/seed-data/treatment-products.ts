/**
 * Productos del catálogo que se asocian a cada servicio ("Para seguir en casa").
 *
 * Criterio: la función que declara el producto en el catálogo coincide con lo que
 * hace el servicio (agua, lípidos, proteína, cuero cabelludo, color, alisado, niños).
 *
 * `evidence`:
 * - "web": la línea o el producto aparece descrito en una fuente externa (fabricante
 *   o distribuidor) con esa función.
 * - "catalogo": solo lo respalda la descripción del catálogo del spa; la búsqueda en
 *   internet no devolvió ficha. Conviene confirmarlo con la ficha del fabricante.
 *
 * Terapia antiácida queda sin productos: ninguno del catálogo declara pH ácido.
 */
export type ProductEvidence = 'web' | 'catalogo';

export interface TreatmentProductLink {
  product: string;
  evidence: ProductEvidence;
}

export interface TreatmentProducts {
  category: string;
  treatment: string;
  products: TreatmentProductLink[];
}

const web = (product: string): TreatmentProductLink => ({
  product,
  evidence: 'web',
});
const catalog = (product: string): TreatmentProductLink => ({
  product,
  evidence: 'catalogo',
});

export const MAX_PRODUCTS_PER_TREATMENT = 4;

export const TREATMENT_PRODUCTS: TreatmentProducts[] = [
  {
    category: 'spa-capilar',
    treatment: 'alisado',
    products: [
      catalog('shampoo-post-keratina-valems'),
      catalog('mascarilla-post-keratina-valems'),
      web('shampoo-smoothing-alfaparf-milano'),
      web('mascarilla-smoothing-alfaparf-milano'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'postalisado',
    products: [
      catalog('shampoo-post-keratina-valems'),
      catalog('mascarilla-post-keratina-valems'),
      catalog('mascarilla-pos-quimica-cacao-amazonica'),
      web('mascarilla-smoothing-alfaparf-milano'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'terapia-disciplinate',
    products: [
      web('shampoo-smoothing-alfaparf-milano'),
      web('mascarilla-smoothing-alfaparf-milano'),
      web('mascarilla-lisos-salerm'),
      web('espray-lisos-salerm'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'terapia-de-hidratacion',
    products: [
      web('mascarilla-nutritive-alfaparf-milano'),
      web('shampoo-nutritive-alfaparf-milano'),
      web('shampoo-hydraday-alter-ego'),
      web('acondicionador-hydraday-alter-ego'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'terapia-de-nutricion',
    products: [
      web('acondicionador-silk-oil-alter-ego'),
      catalog('serum-silk-oil-alter-ego'),
      catalog('serum-coconut-oil-amazonica'),
      catalog('mascarilla-jojoba-amazonica'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'terapia-de-reparacion',
    products: [
      catalog('ritual-multi-proteinas'),
      web('mascarilla-multi-proteinas-salerm'),
      web('balsamo-multi-proteinas-salerm'),
      catalog('q-boost-queratina-hidrolizada-mais'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'terapia-de-rehabilitacion',
    products: [
      catalog('ritual-multi-proteinas'),
      web('mascarilla-nutritive-alfaparf-milano'),
      web('acondicionador-silk-oil-alter-ego'),
      catalog('q-boost-queratina-hidrolizada-mais'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'termopurificacion',
    products: [
      catalog('shampoo-detox-mais'),
      web('shampoo-control-grasa-salerm'),
      web('cepillo-para-limpieza-de-cuero-cabelludo'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'terapia-de-control',
    products: [
      web('shampoo-control-grasa-salerm'),
      web('shampoo-dermocalmante-salerm'),
      catalog('shampoo-detox-mais'),
      catalog('mascarilla-rebalancing-alter-ego'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'terapia-kiss',
    products: [
      catalog('ritual-jolly-kids'),
      catalog('shampoo-jolly-kids-amazonica'),
      catalog('acondicionador-jolly-kids-amazonica'),
      catalog('crema-de-peinar-jolly-kids-amazonica'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'terapia-bano-de-color',
    products: [
      web('shampoo-color-care-alter-ego'),
      web('mascarilla-color-care-alter-ego'),
      web('shampoo-color-duradero-salerm'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'color-terapia',
    products: [
      catalog('ritual-color-duradero-y-equilibrio'),
      web('shampoo-color-care-alter-ego'),
      web('mascarilla-color-care-alter-ego'),
    ],
  },
  {
    category: 'spa-capilar',
    treatment: 'terapia-express',
    products: [
      web('termoprotector-hi-t-security-alter-ego'),
      web('termoprotector-blow-dry-cream-alfaparf-milano'),
      catalog('serum-cristalli-liquidi-alfaparf-milano'),
    ],
  },
  {
    category: 'spa-coreano',
    treatment: 'spa-coreano',
    products: [
      web('cepillo-para-limpieza-de-cuero-cabelludo'),
      web('shampoo-dermocalmante-salerm'),
      catalog('shampoo-detox-mais'),
    ],
  },
];
