/**
 * Junta los pedidos simultáneos iguales en uno solo.
 *
 * Por qué: al abrir el Dashboard, varios componentes montados a la vez (la
 * puerta de AppAutenticada, el Dashboard, las medallas, el layout) piden el
 * mismo dato en el mismo instante, y cada uno hacía su propia consulta a
 * Supabase. Mientras una consulta está en vuelo, los demás reciben esa misma
 * promesa. Al terminar (bien o mal) se olvida: no es una caché, el próximo
 * pedido vuelve a consultar y nunca devuelve datos viejos.
 */
export function shareInFlight<A extends unknown[], T>(
  fn: (...args: A) => Promise<T>,
  keyOf: (...args: A) => string = (...args) => args.join('|'),
): (...args: A) => Promise<T> {
  const enVuelo = new Map<string, Promise<T>>();
  return (...args: A) => {
    const clave = keyOf(...args);
    const existente = enVuelo.get(clave);
    if (existente) return existente;
    const pedido = fn(...args).finally(() => enVuelo.delete(clave));
    enVuelo.set(clave, pedido);
    return pedido;
  };
}
