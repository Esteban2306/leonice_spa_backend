import { HttpException } from '@nestjs/common';
import type Redis from 'ioredis';
import { PrismaService } from '../infrastructure/database/prisma.service';
import { HealthController } from './health.controller';

function build(
  overrides: {
    db?: boolean;
    redis?: boolean;
    schema?: boolean;
  } = {},
) {
  const { db = true, redis = true, schema = true } = overrides;
  const row = jest
    .fn()
    .mockImplementation(() =>
      schema
        ? Promise.resolve(null)
        : Promise.reject(new Error('column missing')),
    );
  const prisma = {
    client: {
      $queryRaw: jest
        .fn()
        .mockImplementation(() =>
          db ? Promise.resolve([1]) : Promise.reject(new Error('db down')),
        ),
      treatment: { findFirst: row },
      reservation: { findFirst: row },
      client: { findFirst: row },
      promotion: { findFirst: row },
    },
  };
  const redisClient = {
    ping: jest
      .fn()
      .mockImplementation(() =>
        redis ? Promise.resolve('PONG') : Promise.reject(new Error('down')),
      ),
  };
  const controller = new HealthController(
    prisma as unknown as PrismaService,
    redisClient as unknown as Redis,
  );
  return { controller, row };
}

async function statusOf(controller: HealthController) {
  try {
    await controller.check();
    return { status: 200 };
  } catch (error) {
    const http = error as HttpException;
    return { status: http.getStatus(), body: http.getResponse() };
  }
}

describe('HealthController', () => {
  it('responde ok cuando base, Redis y esquema están bien', async () => {
    const { controller } = build();
    await expect(controller.check()).resolves.toMatchObject({
      status: 'ok',
      schema: true,
    });
  });

  it('se reporta caído si falta una migración (esquema desactualizado)', async () => {
    const { controller } = build({ schema: false });
    expect(await statusOf(controller)).toMatchObject({
      status: 503,
      body: { schema: false, database: true },
    });
  });

  it('no consulta el esquema si la base no responde', async () => {
    const { controller, row } = build({ db: false });
    expect(await statusOf(controller)).toMatchObject({ status: 503 });
    expect(row).not.toHaveBeenCalled();
  });

  it('se reporta caído si Redis no responde', async () => {
    const { controller } = build({ redis: false });
    expect(await statusOf(controller)).toMatchObject({ status: 503 });
  });
});
