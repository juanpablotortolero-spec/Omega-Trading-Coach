/**
 * Junta los pedidos simultáneos iguales en uno solo.
 *
 * Por qué: al abrir el Dashboard, varios componentes montados a la vez (la
 * puerta de AppAutenticada, el Dashboard, las medallas, el layout) piden el
 * mismo dato en el mismo instante, y cada uno hacía su propia consulta a
 * Supabase. Mientras una consulta está en vuelo, los demás reciben esa misma
 * promesa. Al terminar (bien o mal) se olvida, salvo que se pida `reuseMs`.
 *
 * Con `reuseMs`, un resultado bueno se reutiliza ese tiempo desde que llega. Es
 * para pedidos seguidos, no simultáneos (la puerta de la app pide el Manual y
 * el Dashboard lo vuelve a pedir un instante después). Debe ser corto: un
 * cambio hecho en otro dispositivo no se ve hasta que vence.
 *
 * Quien escribe el dato tiene que llamar a `forget()` después de guardar: si
 * no, un pedido hecho después del guardado podía recibir una consulta que
 * empezó antes y devolver el dato viejo (contraejemplo de TLA-ts, #75).
 */
export type SharedInFlight<A extends unknown[], T> = ((...args: A) => Promise<T>) & {
  /** Suelta las consultas en vuelo y los resultados guardados: el próximo pedido consulta de nuevo. */
  forget: () => void;
};

export type ShareInFlightOptions<A extends unknown[]> = {
  keyOf?: (...args: A) => string;
  /** Cuánto se reutiliza un resultado bueno, en ms. 0 (por defecto): nada. */
  reuseMs?: number;
  /** Reloj, para los tests. */
  now?: () => number;
};

// `expira` es null mientras la consulta está en vuelo.
type Pedido<T> = { promesa: Promise<T>; expira: number | null };

export function shareInFlight<A extends unknown[], T>(
  fn: (...args: A) => Promise<T>,
  opciones: ((...args: A) => string) | ShareInFlightOptions<A> = {},
): SharedInFlight<A, T> {
  const {
    keyOf = (...args: A) => args.join('|'),
    reuseMs = 0,
    now = Date.now,
  } = typeof opciones === 'function' ? { keyOf: opciones } : opciones;
  const pedidos = new Map<string, Pedido<T>>();

  const compartida = (...args: A) => {
    const clave = keyOf(...args);
    const existente = pedidos.get(clave);
    if (existente && (existente.expira === null || now() < existente.expira)) return existente.promesa;

    // Tras un forget() la clave puede tener ya una consulta más nueva: no hay que borrarla.
    const olvidar = () => {
      if (pedidos.get(clave) === pedido) pedidos.delete(clave);
    };
    const promesa = fn(...args).then(
      (resultado) => {
        if (reuseMs > 0) pedido.expira = now() + reuseMs;
        else olvidar();
        return resultado;
      },
      (error: unknown) => {
        olvidar();
        throw error;
      },
    );
    const pedido: Pedido<T> = { promesa, expira: null };
    pedidos.set(clave, pedido);
    return promesa;
  };
  return Object.assign(compartida, { forget: () => pedidos.clear() });
}
