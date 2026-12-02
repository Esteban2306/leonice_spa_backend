import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { CATALOG_CACHE_KEYS } from '../src/catalog/constants/catalog-cache.constants';
import { TREATMENT_PRODUCTS } from './seed-data/treatment-products';

/**
 * Asocia productos del catálogo a los servicios. Solo agrega: nunca borra ni
 * reemplaza lo que el equipo haya asociado desde el panel. Un servicio o un
 * producto que no exista se omite y se avisa.
 */
async function applyLinks(prisma: PrismaClient): Promise<string[]> {
  const touched = new Set<string>();
  for (const entry of TREATMENT_PRODUCTS) {
    const treatment = await prisma.treatment.findFirst({
      where: { slug: entry.treatment, category: { slug: entry.category } },
      select: { id: true },
    });
    if (!treatment) {
      console.log(
        `[productos] El servicio ${entry.category}/${entry.treatment} no existe, se omite.`,
      );
      continue;
    }
    const products = await prisma.product.findMany({
      where: { slug: { in: entry.products.map((link) => link.product) } },
      select: { id: true, slug: true },
    });
    const found = new Set(products.map((product) => product.slug));
    for (const link of entry.products) {
      if (!found.has(link.product)) {
        console.log(
          `[productos] ${entry.treatment}: el producto ${link.product} no existe, se omite.`,
        );
      }
    }
    const created = await prisma.treatmentProductRecommendation.createMany({
      data: products.map((product) => ({
        treatmentId: treatment.id,
        productId: product.id,
      })),
      skipDuplicates: true,
    });
    touched.add(treatment.id);
    console.log(
      `[productos] ${entry.treatment}: ${created.count} asociados nuevos de ${products.length}.`,
    );
  }
  return [...touched];
}

async function invalidateCache(treatmentIds: string[]) {
  const url = process.env.REDIS_URL;
  if (!url) {
    console.log(
      '[productos] REDIS_URL no definida: la caché del catálogo expira sola en 5 minutos.',
    );
    return;
  }
  const redis = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 });
  try {
    await redis.connect();
    await redis.del(
      CATALOG_CACHE_KEYS.showcase,
      CATALOG_CACHE_KEYS.treatments,
      ...treatmentIds.map((id) => CATALOG_CACHE_KEYS.recommendation(id)),
    );
    console.log('[productos] Caché del catálogo invalidada.');
  } catch (error) {
    console.log(
      `[productos] No se pudo invalidar la caché: ${(error as Error).message}`,
    );
  } finally {
    redis.disconnect();
  }
}

async function main() {
  const prisma = new PrismaClient();
  let touched: string[] = [];
  try {
    touched = await applyLinks(prisma);
  } finally {
    await prisma.$disconnect();
  }
  await invalidateCache(touched);
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
