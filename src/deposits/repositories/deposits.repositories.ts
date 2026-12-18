import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CreateDepositData } from '../types/deposits.types';
import { LATEST_DEPOSIT_ORDER } from '../../reservations/repositories/reservation.selects';
import {
  DepositCoverage,
  DepositStatus,
  DepositVerificationMethod,
  Prisma,
  PrismaClient,
} from '@prisma/client';

type PrismaClientOrTx = PrismaClient | Prisma.TransactionClient;

@Injectable()
export class DepositsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    data: CreateDepositData,
    client: PrismaClientOrTx = this.prisma.client,
  ) {
    return client.depositRecord.create({ data });
  }

  async supersedePendingProofs(
    reservationId: string,
    reason: string,
    client: PrismaClientOrTx = this.prisma.client,
  ): Promise<number> {
    const result = await client.depositRecord.updateMany({
      where: { reservationId, status: DepositStatus.PENDIENTE },
      data: { status: DepositStatus.RECHAZADO, rejectionReason: reason },
    });
    return result.count;
  }

  findLatestByReservationId(
    reservationId: string,
    client: PrismaClientOrTx = this.prisma.client,
  ) {
    return client.depositRecord.findFirst({
      where: { reservationId },
      orderBy: LATEST_DEPOSIT_ORDER,
    });
  }

  findAllByReservationId(reservationId: string) {
    return this.prisma.client.depositRecord.findMany({
      where: {
        reservationId,
      },
      orderBy: LATEST_DEPOSIT_ORDER,
      select: {
        id: true,
        reservationId: true,
        method: true,
        status: true,
        coverage: true,
        imageUrl: true,
        verifiedByUserId: true,
        verifiedAt: true,
        rejectionReason: true,
        createdAt: true,
        updatedAt: true,
        amount: true,
        appliedToReservationId: true,
        verificationStatus: true,
        verificationData: true,
      },
    });
  }

  async findMany(
    filters: {
      status?: DepositStatus;
      method?: DepositVerificationMethod;
      reservationId?: string;
      clientId?: string;
    },
    pagination?: {
      page: number;
      pageSize: number;
    },
  ) {
    const where = {
      ...(filters.status
        ? {
            status: filters.status,
          }
        : {}),

      ...(filters.method
        ? {
            method: filters.method,
          }
        : {}),

      ...(filters.reservationId
        ? {
            reservationId: filters.reservationId,
          }
        : {}),

      ...(filters.clientId
        ? {
            reservation: {
              clientId: filters.clientId,
            },
          }
        : {}),
    };

    const page = pagination?.page ?? 1;
    const pageSize = pagination?.pageSize ?? 20;

    const skip = (page - 1) * pageSize;

    const [deposits, total] = await this.prisma.client.$transaction([
      this.prisma.client.depositRecord.findMany({
        where,
        orderBy: LATEST_DEPOSIT_ORDER,
        skip,
        take: pageSize,
        include: {
          reservation: {
            select: {
              id: true,
              status: true,
              scheduledStart: true,
              client: { select: { id: true, name: true, phone: true } },
              treatment: { select: { id: true, name: true } },
              category: { select: { id: true, name: true } },
            },
          },
        },
      }),

      this.prisma.client.depositRecord.count({
        where,
      }),
    ]);

    return {
      data: deposits,

      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  createConfirmedWithoutProof(
    reservationId: string,
    adminUserId: string | null,
    coverage: DepositCoverage,
    amount: number,
    client: PrismaClientOrTx = this.prisma.client,
  ) {
    return client.depositRecord.create({
      data: {
        reservationId,
        method: DepositVerificationMethod.MANUAL,
        status: DepositStatus.CONFIRMADO,
        coverage,
        amount,
        verifiedByUserId: adminUserId,
        verifiedAt: new Date(),
      },
    });
  }

  /**
   * Abono confirmado de una cita pagada con una transferencia compartida: copia
   * el comprobante y lo leído, sin el id del veredicto (que es único y queda en
   * el abono original).
   */
  createConfirmedCopy(
    source: {
      imageUrl: string | null;
      imageCloudinaryId: string | null;
      verificationStatus: string | null;
      verificationData: Prisma.JsonValue | null;
    },
    reservationId: string,
    adminUserId: string | null,
    coverage: DepositCoverage,
    amount: number,
    client: PrismaClientOrTx = this.prisma.client,
  ) {
    return client.depositRecord.create({
      data: {
        reservationId,
        method: DepositVerificationMethod.MANUAL,
        status: DepositStatus.CONFIRMADO,
        coverage,
        amount,
        imageUrl: source.imageUrl,
        imageCloudinaryId: source.imageCloudinaryId,
        verificationStatus: source.verificationStatus,
        verificationData: source.verificationData ?? undefined,
        verifiedByUserId: adminUserId,
        verifiedAt: new Date(),
      },
    });
  }

  async markConfirmedIfPending(
    id: string,
    adminUserId: string | null,
    coverage: DepositCoverage,
    amount: number,
    client: PrismaClientOrTx = this.prisma.client,
  ): Promise<boolean> {
    const result = await client.depositRecord.updateMany({
      where: { id, status: DepositStatus.PENDIENTE },
      data: {
        status: DepositStatus.CONFIRMADO,
        coverage,
        amount,
        verifiedByUserId: adminUserId,
        verifiedAt: new Date(),
      },
    });
    return result.count === 1;
  }

  findById(id: string, client: PrismaClientOrTx = this.prisma.client) {
    return client.depositRecord.findUnique({ where: { id } });
  }

  async markRejectedIfPending(
    id: string,
    adminUserId: string,
    reason: string,
    client: PrismaClientOrTx = this.prisma.client,
  ): Promise<boolean> {
    const result = await client.depositRecord.updateMany({
      where: { id, status: DepositStatus.PENDIENTE },
      data: {
        status: DepositStatus.RECHAZADO,
        rejectionReason: reason,
        verifiedByUserId: adminUserId,
        verifiedAt: new Date(),
      },
    });
    return result.count === 1;
  }
}
