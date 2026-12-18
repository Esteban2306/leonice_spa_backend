import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { DepositsRepository } from '../repositories/deposits.repositories';
import { CloudinaryService } from 'src/infrastructure/cloudinary/cloudinary.service';
import { ConfirmDepositOrchestrator } from 'src/reservations/orchestrators/confirm-deposit.orchestrator';
import { ReservationsRepository } from 'src/reservations/repositories/reservations.repository';
import { SubmitParams } from '../types/deposits.types';
import { normalizePhone } from 'src/clients/utils/normalize-phone.util';
import { DepositStatus, ReservationStatus } from '@prisma/client';
import { DomainException } from 'src/common/exceptions/domain.exception';
import { AppException } from 'src/common/errors/app.exception';
import { EventBusService } from 'src/common/events/event.service';
import { EVENT_TYPES } from 'src/common/events/constants/event.types';
import { readDepositApprovalRequired } from 'src/reservations/service/reservation-flow-settings';
import { priceUnitsOf } from 'src/common/money/price-units';
import { evaluateReceiptAutoApproval } from '../domain/receipt-auto-approval';
import { ApproveDepositOrchestrator } from './approve-deposit.orchestrator';

export const SUPERSEDED_PROOF_REASON =
  'Reemplazado por un comprobante más reciente';

@Injectable()
export class SubmitDepositProofOrchestrator {
  private readonly logger = new Logger(SubmitDepositProofOrchestrator.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly depositsRepository: DepositsRepository,
    private readonly reservationRepository: ReservationsRepository,
    private readonly cloudinary: CloudinaryService,
    private readonly confirmDepositOrchestrator: ConfirmDepositOrchestrator,
    private readonly eventBus: EventBusService,
    private readonly approveDeposit: ApproveDepositOrchestrator,
  ) {}

  /** Si este veredicto de Conduit ya se registró (reintento de la herramienta), devuelve ese depósito. */
  findByVerificationId(verificationId: string) {
    return this.prisma.client.depositRecord.findUnique({
      where: { conduitVerificationId: verificationId },
    });
  }

  /** Reservas ya confirmadas con este comprobante (para el reintento de la herramienta). */
  async confirmedReservationIdsOf(deposit: {
    status: DepositStatus;
    imageCloudinaryId: string | null;
    reservationId: string;
  }): Promise<string[]> {
    if (deposit.status !== DepositStatus.CONFIRMADO) return [];
    if (!deposit.imageCloudinaryId) return [deposit.reservationId];
    const rows = await this.prisma.client.depositRecord.findMany({
      where: {
        imageCloudinaryId: deposit.imageCloudinaryId,
        status: DepositStatus.CONFIRMADO,
      },
      select: { reservationId: true },
    });
    return rows.map((r) => r.reservationId);
  }

  async assertCanSubmit(reservationId: string, phone: string) {
    const reservation =
      await this.reservationRepository.findByIdWithClientPhone(reservationId);

    if (!reservation) throw new NotFoundException('Reserva no encontrada');

    if (normalizePhone(phone) !== reservation.client.phone) {
      throw new ForbiddenException(
        'No se pudo verificar la propiedad de esta reserva',
      );
    }
    if (reservation.status !== ReservationStatus.PENDIENTE_DEPOSITO) {
      throw new DomainException(
        `Esta reserva no está esperando un depósito (estado actual: ${reservation.status})`,
      );
    }
    return reservation;
  }

  async execute(params: SubmitParams) {
    let uploaded = params.preUploadedImage;
    try {
      const reservation = await this.assertCanSubmit(
        params.reservationId,
        params.phone,
      );
      uploaded ??= await this.uploadProof(params);
      const deposit = await this.recordProof(params, uploaded);
      const confirmed = await this.afterRecorded(params, reservation, deposit);
      return { ...deposit, autoConfirmedReservationIds: confirmed };
    } catch (error) {
      if (uploaded && !(await this.isRecorded(uploaded.publicId))) {
        await this.discardQuietly(uploaded.publicId);
      }
      throw error;
    }
  }

  private async uploadProof(params: SubmitParams) {
    if (!params.fileBuffer) return undefined;
    try {
      return await this.cloudinary.uploadDepositProof(
        params.fileBuffer,
        params.reservationId,
      );
    } catch (error) {
      this.logger.error(
        `Fallo subiendo el comprobante de la reserva ${params.reservationId}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new AppException('DEPOSIT_PROOF_UPLOAD_FAILED', { cause: error });
    }
  }

  private async isRecorded(publicId: string) {
    const count = await this.prisma.client.depositRecord.count({
      where: { imageCloudinaryId: publicId },
    });
    return count > 0;
  }

  private async discardQuietly(publicId: string) {
    try {
      await this.cloudinary.destroyImage(publicId);
    } catch (error) {
      this.logger.warn(
        `No se pudo borrar el comprobante huérfano ${publicId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async recordProof(
    params: SubmitParams,
    uploaded: { url: string; publicId: string } | undefined,
  ) {
    return this.prisma.client.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: ReservationStatus }[]>`
        SELECT status FROM reservations WHERE id = ${params.reservationId} FOR UPDATE`;
      const currentStatus = locked[0]?.status;
      if (currentStatus !== ReservationStatus.PENDIENTE_DEPOSITO) {
        throw new DomainException(
          `Esta reserva no está esperando un depósito (estado actual: ${currentStatus ?? 'desconocido'})`,
        );
      }

      await this.depositsRepository.supersedePendingProofs(
        params.reservationId,
        SUPERSEDED_PROOF_REASON,
        tx,
      );

      return params.strategy.submitProof(
        {
          reservationId: params.reservationId,
          imageUrl: uploaded?.url,
          imageCloudinaryId: uploaded?.publicId,
          coverage: params.coverage,
          verification: params.verification,
        },
        tx,
      );
    });
  }

  private async afterRecorded(
    params: SubmitParams,
    reservation: { clientId: string; client: { phone: string } },
    deposit: { id: string; status: DepositStatus; imageUrl: string | null },
  ): Promise<string[]> {
    if (deposit.status === DepositStatus.CONFIRMADO) {
      await this.confirmDepositOrchestrator.execute(params.reservationId);
      return [params.reservationId];
    }
    const autoConfirmed = await this.tryAutoApprove(params, deposit);
    if (autoConfirmed.length > 0) return autoConfirmed;
    this.eventBus.publish(EVENT_TYPES.DEPOSIT_SUBMITTED_FOR_REVIEW, {
      depositId: deposit.id,
      reservationId: params.reservationId,
      clientId: reservation.clientId,
      clientPhone: reservation.client.phone,
      imageUrl: deposit.imageUrl ?? '',
    });
    return [];
  }

  /**
   * Con la aprobación manual apagada, un comprobante verificado que pasa los
   * filtros (monto mínimo, máximo 3 días y cuenta correcta) confirma la cita
   * solo. Si no pasa, o algo falla, queda pendiente de revisión como siempre.
   */
  private async tryAutoApprove(
    params: SubmitParams,
    deposit: { id: string; status: DepositStatus },
  ): Promise<string[]> {
    if (!params.verification || deposit.status !== DepositStatus.PENDIENTE) {
      return [];
    }
    try {
      if (await readDepositApprovalRequired(this.prisma)) return [];
      const settings = await this.prisma.client.businessSettings.findUnique({
        where: { id: 'default' },
        select: { depositAmount: true, depositInstructions: true },
      });
      const decision = evaluateReceiptAutoApproval({
        verificationStatus: params.verification.verificationStatus,
        verificationData: params.verification.verificationData,
        minimumCop:
          settings?.depositAmount != null
            ? settings.depositAmount * 1000
            : null,
        instructions: settings?.depositInstructions ?? null,
        now: new Date(),
      });
      if (!decision.approved) {
        this.logger.log(
          `Comprobante de la reserva ${params.reservationId} queda en revisión: ${decision.failures.join(', ')}`,
        );
        return [];
      }
      const approved = await this.approveDeposit.executeTransfer({
        reservationId: params.reservationId,
        // El abono se guarda en miles de COP, como lo envía el panel.
        amount: priceUnitsOf(decision.amount),
        minimum: settings?.depositAmount ?? 0,
      });
      return approved.approvedReservationIds;
    } catch (error) {
      this.logger.error(
        `No se pudo aprobar sola la reserva ${params.reservationId}; queda en revisión`,
        error instanceof Error ? error.stack : String(error),
      );
      return [];
    }
  }
}
