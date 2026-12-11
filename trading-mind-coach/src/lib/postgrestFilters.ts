// Filtros `.or()` de PostgREST armados de forma segura.
//
// `.or()` recibe un texto: si un valor con comas o paréntesis llegara ahí,
// podría agregar condiciones al filtro (inyección de filtros de PostgREST,
// auditoría B8). Hoy los ids salen de la sesión, pero validar que sean UUID
// antes de pegarlos cierra la puerta si algún día llega un valor del usuario.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Lanza un error si el valor no es un UUID; devuelve el mismo valor si lo es. */
export function requireUuid(value: string, label = 'id'): string {
  if (!isUuid(value)) throw new Error(`${label} no es un identificador válido.`);
  return value;
}

/** Filas donde el usuario aparece en cualquiera de las dos columnas. */
export function eitherColumnEquals(columnA: string, columnB: string, userId: string): string {
  const id = requireUuid(userId, 'userId');
  return `${columnA}.eq.${id},${columnB}.eq.${id}`;
}

/** Filas que unen a los dos usuarios, en cualquier sentido (de A a B o de B a A). */
export function pairInEitherDirection(fromColumn: string, toColumn: string, userA: string, userB: string): string {
  const a = requireUuid(userA, 'userA');
  const b = requireUuid(userB, 'userB');
  return `and(${fromColumn}.eq.${a},${toColumn}.eq.${b}),and(${fromColumn}.eq.${b},${toColumn}.eq.${a})`;
}
