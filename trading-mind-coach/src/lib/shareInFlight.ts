/**
 * Junta los pedidos simultáneos iguales en uno solo.
 *
 * Por qué: al abrir el Dashboard, varios componentes montados a la vez (la
 * puerta de AppAutenticada, el Dashboard, las medallas, el layout) piden el
 * mismo dato en el mismo instante, y cada uno hacía su propia consulta a
 * Supabase. Mientras una consulta está en vuelo, los demás reciben esa misma
 * promesa. Al terminar (bien o mal) se olvida: no es una caché.
 *
 * Quien escribe el dato tiene que llamar a `forget()` después de guardar: si
 * no, un pedido hecho después del guardado podía recibir una consulta que
 * empezó antes y devolver el dato viejo (contraejemplo de TLA-ts, #75).
 */
export type SharedInFlight<A extends unknown[], T> = ((...args: A) => Promise<T>) & {
  /** Suelta las consultas en vuelo: el próximo pedido consulta de nuevo. */
  forget: () => void;
};

export function shareInFlight<A extends unknown[], T>(
  fn: (...args: A) => Promise<T>,
  keyOf: (...args: A) => string = (...args) => args.join('|'),
): SharedInFlight<A, T> {
  const enVuelo = new Map<string, Promise<T>>();
  const compartida = (...args: A) => {
    const clave = keyOf(...args);
    const existente = enVuelo.get(clave);
    if (existente) return existente;
    const pedido: Promise<T> = fn(...args).finally(() => {
      // Tras un forget() la clave puede tener ya una consulta más nueva: no hay que borrarla.
      if (enVuelo.get(clave) === pedido) enVuelo.delete(clave);
    });
    enVuelo.set(clave, pedido);
    return pedido;
  };
  return Object.assign(compartida, { forget: () => enVuelo.clear() });
}
