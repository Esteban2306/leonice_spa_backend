import 'reflect-metadata';
import { DepositsController } from './deposits.controller';

describe('rutas de depósitos', () => {
  it('ya no existe una ruta que confirme un abono sin veredicto', () => {
    const routes = Object.getOwnPropertyNames(DepositsController.prototype);
    expect(routes).not.toContain('submitAutomaticProof');
  });
});
