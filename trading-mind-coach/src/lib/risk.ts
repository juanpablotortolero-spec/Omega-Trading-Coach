/**
 * % de distancia ya consumida hacia la quema de una cuenta de fondeo — misma
 * fórmula para la tarjeta de Conexiones, el Gestor de Riesgo de Omega Coach y
 * el aviso de escritorio, para que nunca se desincronicen entre sí.
 */
export function computeDangerPct(startingBalance: number, currentBalance: number, drawdownLimit: number): number {
  const cushion = startingBalance - drawdownLimit;
  // Sin colchón (MLL igual o por encima del saldo inicial, cuenta mal cargada o
  // vieja) no hay distancia que repartir: dividir daría NaN o un % invertido.
  // Solo importa de qué lado del límite está el saldo.
  if (cushion <= 0) return currentBalance <= drawdownLimit ? 100 : 0;
  return Math.round(Math.min(100, Math.max(0, ((startingBalance - currentBalance) / cushion) * 100)));
}

/** Desde este % una cuenta se marca «en riesgo» (tarjeta, Gestor de Riesgo y aviso de escritorio). */
export const RISK_LOCK_DANGER_PCT = 80;
