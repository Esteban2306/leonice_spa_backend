import { ProductOrdersService } from '../product-orders/product-orders.service';
import { orderCode } from '../product-orders/domain/order-pricing';
import { formatPesos } from '../product-orders/domain/order-text';
import {
  Body,
  Controller,
  Get,
  Headers,
  Logger,
  NotFoundException,
  Post,
  Query,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  depositVerificationOf,
  readPassport,
} from '../conduit/verification/conduit-passport.reader';
import type { PassportHeaders } from '../conduit/verification/conduit-passport.reader';
import { ConduitTool } from '../conduit/decorators/conduit-tool.decorator';
import { VerifiedPhone } from '../conduit/decorators/verified-phone.decorator';
import { PendingDepositLookupService } from './services/pending-deposit-lookup.service';
import { SubmitDepositProofOrchestrator } from './orchestrator/submit-deposit-proof.orchestrator';
import { ManualDepositVerificationStrategy } from './strategies/manual-deposit-verification.strategy';
import { CloudinaryService } from '../infrastructure/cloudinary/cloudinary.service';
import { SubmitConduitDepositDto } from './dto/submit-conduit-deposit.dto';
import { assertValidImageDataUri } from './validators/assert-valid-image-data-uri';
import { FindDepositsQueryDto } from './dto/find-deposits-query.dto';
import { DepositsRepository } from './repositories/deposits.repositories';
import { DepositCreditService } from 'src/reservations/service/deposit-credit.service';
import { FindClientCreditsQueryDto } from './dto/find-client-credits-query.dto';

export const DEPOSIT_PENDING_HINT =
  'Si dice que pagará o enviará el anticipo, aunque sea días después de agendar: dile que sí, que ese abono es para su cita forThisDeposit (servicio y appointment) y que te envíe aquí la foto del comprobante, recordándole el plazo que diga plazo en info_negocio (si no hay plazo, sin presionarla). Con la foto, registrar_comprobante_automatico con ese reservationId.';

export const DEPOSIT_PENDING_MANY_HINT =
  'Tiene varias citas esperando anticipo (candidates). Antes de registrar nada, nómbraselas con servicio, día y hora y pregúntale para cuál es el abono; con su respuesta, registrar_comprobante_automatico con el reservationId de esa cita. Si agendó varias juntas en esta conversación (bookedTogether) y su comprobante cubre más de un anticipo, el sistema las confirma todas con ese mismo comprobante; las demás citas no se tocan. Recuérdale el plazo que diga plazo en info_negocio (si no hay plazo, sin presionarla).';

export const RELEASED_HINT =
  'No tiene citas esperando anticipo, pero su cita releasedForMissingDeposit se liberó porque faltaba el anticipo: díselo con amabilidad, sin culparla. Si ya pagó o envía el comprobante, pasar_a_persona (motivo: pagó el anticipo de una cita liberada) para que el equipo la reactive. Si aún no paga, ofrécele volver a apartar ese mismo horario si sigue libre (consultar_disponibilidad) u otro cupo.';

/** Qué le dice el bot a la clienta tras registrar el comprobante. */
export function depositOutcomeHint(confirmedCount: number): string {
  if (confirmedCount > 1) {
    return `El comprobante es válido y el sistema ya confirmó ${confirmedCount} citas, cada una con su propio abono. Díselo con alegría y despídete; no pidas nada más.`;
  }
  if (confirmedCount === 1) {
    return 'El comprobante es válido y el sistema ya confirmó la cita. Díselo con alegría, repítele día y hora y despídete; no pidas nada más.';
  }
  return 'El comprobante quedó registrado y el equipo lo revisará y confirmará la cita. Díselo así; nunca des el pago por confirmado.';
}

export const NO_PENDING_HINT =
  'No tiene citas esperando anticipo ni un pedido de productos abierto, así que no hay nada contra qué cuadrar un pago. Si dice que ya pagó, transfirió o envió plata (aunque sea por otra persona): no le pidas más datos, no le confirmes ni le niegues el pago y pasar_a_persona en este mismo turno (motivo: pago sin anticipo ni pedido pendiente, con el monto y a nombre de quién dice que es); dile en una línea que ya pasaste su mensaje al equipo y una persona lo revisará por aquí. Si su cita ya está confirmada y pregunta si llegó el abono, revisa reservas_proximas antes de pasarla. Si solo pregunta si debe algo, dile con amabilidad que no tiene ningún anticipo pendiente.';

export function depositHint(
  deposits: {
    candidates: unknown[];
    releasedForMissingDeposit: unknown;
  },
  hasOpenProductOrder: boolean,
): string | null {
  if (deposits.candidates.length > 1) return DEPOSIT_PENDING_MANY_HINT;
  if (deposits.candidates.length === 1) return DEPOSIT_PENDING_HINT;
  if (deposits.releasedForMissingDeposit) return RELEASED_HINT;
  return hasOpenProductOrder ? null : NO_PENDING_HINT;
}

@Controller({ path: 'deposits', version: '1' })
export class DepositsLookupController {
  private readonly logger = new Logger(DepositsLookupController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly lookupService: PendingDepositLookupService,
    private readonly submitOrchestrator: SubmitDepositProofOrchestrator,
    private readonly manualStrategy: ManualDepositVerificationStrategy,
    private readonly cloudinary: CloudinaryService,
    private readonly depositsRepository: DepositsRepository,
    private readonly depositCredit: DepositCreditService,
    private readonly productOrders: ProductOrdersService,
  ) {}

  @Get()
  findMany(@Query() query: FindDepositsQueryDto) {
    return this.depositsRepository.findMany(
      {
        status: query.status,
        method: query.method,
        reservationId: query.reservationId,
        clientId: query.clientId,
      },
      {
        page: query.page,
        pageSize: query.pageSize,
      },
    );
  }

  @Get('credits')
  findCredits(@Query() query: FindClientCreditsQueryDto) {
    return this.depositCredit.summarizeForClient(query.clientId);
  }

  @ConduitTool({ requiresVerifiedContact: true })
  @Get('pending')
  async findPending(@VerifiedPhone() phone: string) {
    const [deposits, order] = await Promise.all([
      this.lookupService.findCandidates(phone).catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return {
            clientName: null,
            candidates: [],
            releasedForMissingDeposit: null,
          };
        }
        throw error;
      }),
      this.productOrders.openOrderFor({ phone, lid: null }),
    ]);
    return {
      ...deposits,
      hint: depositHint(deposits, Boolean(order)),
      openProductOrder: order
        ? {
            orderCode: orderCode(order.number),
            status: order.status,
            total:
              order.total === null ? null : formatPesos(Number(order.total)),
          }
        : null,
    };
  }

  @ConduitTool({ requiresVerifiedContact: true })
  @Post('automatic')
  async submitAutomaticProof(
    @Body() dto: SubmitConduitDepositDto,
    @VerifiedPhone() phone: string,
    @Headers() headers: PassportHeaders,
  ) {
    // Lo que Conduit verificó de la imagen. Nunca rechaza: sin pasaporte, con
    // firma inválida o sin verificar, el comprobante queda pendiente de revisión.
    const reading = readPassport(headers, {
      secret: this.config.getOrThrow<string>('CONDUIT_TOOL_API_KEY'),
    });
    const verification = depositVerificationOf(reading);
    if (reading.kind === 'invalid') {
      this.logger.warn(
        `Pasaporte de verificación inválido (${reading.why}): el comprobante queda pendiente de revisión`,
      );
    }

    // Reintento de la herramienta con el mismo veredicto: no se vuelve a registrar.
    if (verification.conduitVerificationId) {
      const existing = await this.submitOrchestrator.findByVerificationId(
        verification.conduitVerificationId,
      );
      if (existing) {
        return this.botView({
          ...existing,
          autoConfirmedReservationIds:
            await this.submitOrchestrator.confirmedReservationIdsOf(existing),
        });
      }
    }

    const reservationId =
      dto.reservationId ?? (await this.lookupService.resolveSingle(phone));

    assertValidImageDataUri(dto.imageBase64);
    await this.submitOrchestrator.assertCanSubmit(reservationId, phone);
    const uploaded = await this.cloudinary.uploadDepositProofFromBase64(
      dto.imageBase64,
      reservationId,
    );

    const deposit = await this.submitOrchestrator.execute({
      strategy: this.manualStrategy,
      reservationId,
      phone,
      preUploadedImage: uploaded,
      verification,
    });
    return this.botView(deposit);
  }

  /** Lo que ve el bot: sin los datos de la verificación (códigos internos) ni su id. */
  private botView<
    T extends {
      conduitVerificationId?: unknown;
      verificationStatus?: unknown;
      verificationData?: unknown;
      autoConfirmedReservationIds?: string[];
    },
  >(deposit: T) {
    const {
      conduitVerificationId: _id,
      verificationStatus: _status,
      verificationData: _data,
      autoConfirmedReservationIds,
      ...visible
    } = deposit;
    const confirmed = autoConfirmedReservationIds?.length ?? 0;
    return {
      ...visible,
      citasConfirmadas: confirmed,
      hint: depositOutcomeHint(confirmed),
    };
  }
}
