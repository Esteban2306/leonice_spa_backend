import {
  DepositCoverage,
  DepositRecord,
  DepositVerificationMethod,
  Prisma,
} from '@prisma/client';

import { DepositVerificationData } from 'src/conduit/verification/conduit-passport.reader';

export interface SubmitProofInput {
  reservationId: string;
  imageUrl?: string;
  imageCloudinaryId?: string;
  coverage?: DepositCoverage;
  verification?: DepositVerificationData;
}

export interface DepositVerificationStrategy {
  readonly method: DepositVerificationMethod;
  submitProof(
    input: SubmitProofInput,
    tx?: Prisma.TransactionClient,
  ): Promise<DepositRecord>;
}
