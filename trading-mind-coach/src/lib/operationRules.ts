/**
 * Una operación del journal se guarda solo si tiene símbolo y dirección
 * (`replaceOperations`). El sellado tiene que calcular puntos y misiones con
 * esa misma lista: la base valida los puntos Virtus contra lo guardado, así
 * que contar una operación a medio llenar haría que rechace el sellado.
 */
export function isPersistableOperation(op: { symbol: string; direction: string | null }): boolean {
  return op.symbol.trim().length > 0 && Boolean(op.direction);
}
