import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { CATALOG_CACHE_KEYS } from '../src/catalog/constants/catalog-cache.constants';
import { TREATMENT_CONTENT } from './seed-data/treatment-content';

async function applyContent(prisma: PrismaClient) {
  for (const category of TREATMENT_CONTENT) {
    const found = await prisma.category.findUnique({
      where: { slug: category.slug },
    });
    if (!found) {
      console.log(
        `[contenido] La categoría ${category.slug} no existe, se omite.`,
      );
      continue;
    }
    await prisma.category.update({
      where: { id: found.id },
      data: {
        displayOrder: category.displayOrder,
        showOnWebsite: category.showOnWebsite,
        iconKey: category.iconKey,
        tagline: category.tagline,
        description: category.description,
      },
    });

    for (const content of category.treatments) {
      const treatment = await prisma.treatment.findUnique({
        where: {
          categoryId_slug: { categoryId: found.id, slug: content.slug },
        },
      });
      if (!treatment) {
        console.log(
          `[contenido] El servicio ${category.slug}/${content.slug} no existe, se omite.`,
        );
        continue;
      }
      await prisma.$transaction([
        prisma.treatment.update({
          where: { id: treatment.id },
          data: {
            ...(content.displayOrder === undefined
              ? {}
              : { displayOrder: content.displayOrder }),
            tagline: content.tagline,
            summary: content.summary,
            idealFor: content.idealFor,
            benefits: content.benefits,
            results: content.results,
            aftercare: content.aftercare,
            considerations: content.considerations,
            recommendedFrequency: content.recommendedFrequency,
          },
        }),
        prisma.treatmentStep.deleteMany({
          where: { treatmentId: treatment.id },
        }),
        prisma.treatmentStep.createMany({
          data: content.steps.map((step, index) => ({
            treatmentId: treatment.id,
            position: index + 1,
            title: step.title,
            description: step.description,
          })),
        }),
      ]);
      console.log(`[contenido] ${category.slug}/${content.slug} actualizado.`);
    }
  }
}

async function invalidateCache() {
  const url = process.env.REDIS_URL;
  if (!url) {
    console.log(
      '[contenido] REDIS_URL no definida: la caché del catálogo expira sola en 5 minutos.',
    );
    return;
  }
  const redis = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 });
  try {
    await redis.connect();
    await redis.del(CATALOG_CACHE_KEYS.showcase, CATALOG_CACHE_KEYS.treatments);
    console.log('[contenido] Caché del catálogo invalidada.');
  } catch (error) {
    console.log(
      `[contenido] No se pudo invalidar la caché: ${(error as Error).message}`,
    );
  } finally {
    redis.disconnect();
  }
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await applyContent(prisma);
  } finally {
    await prisma.$disconnect();
  }
  await invalidateCache();
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
