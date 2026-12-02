import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Inject,
} from '@nestjs/common';
import Redis from 'ioredis';
import { Public } from '../auth/decorators/public.decorator';
import { PrismaService } from '../infrastructure/database/prisma.service';
import { REDIS_CLIENT } from '../infrastructure/redis/redis.constants';

const SCHEMA_CHECK_TIMEOUT_MS = 3_000;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('schema check timeout')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  @Public()
  @Get()
  async check() {
    const [dbOk, redisOk] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
    ]);
    const schemaOk = dbOk && (await this.checkSchema());

    if (!dbOk || !redisOk || !schemaOk) {
      throw new HttpException(
        { status: 'error', database: dbOk, redis: redisOk, schema: schemaOk },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return {
      status: 'ok',
      database: true,
      redis: true,
      schema: true,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Lee una fila con todas las columnas de los modelos centrales. Si hay una
   * migración sin aplicar, la consulta falla y el servicio se reporta caído
   * en vez de responder 500 en las rutas de negocio.
   */
  private async checkSchema(): Promise<boolean> {
    const db = this.prisma.client;
    try {
      await withTimeout(
        Promise.all([
          db.treatment.findFirst(),
          db.reservation.findFirst(),
          db.client.findFirst(),
          db.promotion.findFirst(),
        ]),
        SCHEMA_CHECK_TIMEOUT_MS,
      );
      return true;
    } catch {
      return false;
    }
  }

  private async checkDatabase(): Promise<boolean> {
    try {
      await this.prisma.client.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  private async checkRedis(): Promise<boolean> {
    try {
      await this.redis.ping();
      return true;
    } catch {
      return false;
    }
  }
}
