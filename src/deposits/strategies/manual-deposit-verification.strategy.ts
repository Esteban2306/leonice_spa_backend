import { Injectable } from '@nestjs/common';
import {
  DepositVerificationStrategy,
  SubmitProofInput,
} from './deposit-verification.strategy.interface';
import {
  DepositStatus,
  DepositVerificationMethod,
  Prisma,
} from '@prisma/client';
import { DepositsRepository } from '../repositories/deposits.repositories';

@Injectable()
export class ManualDepositVerificationStrategy implements DepositVerificationStrategy {
  readonly method = DepositVerificationMethod.MANUAL;

  constructor(private readonly repository: DepositsRepository) {}

  async submitProof(input: SubmitProofInput, tx?: Prisma.TransactionClient) {
    return this.repository.create(
      {
        reservationId: input.reservationId,
        method: this.method,
        status: DepositStatus.PENDIENTE,
        coverage: null,
        imageUrl: input.imageUrl,
        imageCloudinaryId: input.imageCloudinaryId,
        // El veredicto solo informa a quien revisa: el estado sigue siendo PENDIENTE.
        ...(input.verification && {
          conduitVerificationId: input.verification.conduitVerificationId,
          verificationStatus: input.verification.verificationStatus,
          verificationData:
            (input.verification
              .verificationData as Prisma.InputJsonObject | null) ?? undefined,
        }),
      },
      tx,
    );
  }
}
