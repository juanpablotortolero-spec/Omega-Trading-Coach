// Supabase falso para los tests E2E (paso 9 de docs/PIRAMIDE_TESTING.md).
// Por qué: la única base es producción; los recorridos del navegador no deben
// tocarla. La app se construye apuntando a SUPABASE_FALSO_URL y cada test
// intercepta esas peticiones con page.route y responde desde una memoria
// propia (tablas como listas de filas).
import type { Page, Route } from '@playwright/test';

export const SUPABASE_FALSO_URL = 'http://supabase.test';

export type Fila = Record<string, unknown>;

export type UsuarioFalso = { id: string; email: string };

type Rpc = (args: Record<string, unknown>, db: SupabaseFalso) => unknown;

/** JWT sin firma válida: la app solo lo decodifica, no lo verifica. */
function jwtFalso(usuario: UsuarioFalso): string {
  const b64 = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const ahora = Math.floor(Date.now() / 1000);
  return [
    b64({ alg: 'HS256', typ: 'JWT' }),
    b64({
      sub: usuario.id,
      email: usuario.email,
      role: 'authenticated',
      aud: 'authenticated',
      iat: ahora,
      exp: ahora + 3600,
    }),
    'firma-falsa',
  ].join('.');
}

function usuarioAuth(usuario: UsuarioFalso) {
  return {
    id: usuario.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: usuario.email,
    email_confirmed_at: '2026-01-01T00:00:00Z',
    app_metadata: { provider: 'email' },
    user_metadata: {},
    created_at: '2026-01-01T00:00:00Z',
  };
}

/** Aplica los filtros de PostgREST que usa la app (eq, neq, is, in, gt/gte/lt/lte). */
function cumpleFiltro(fila: Fila, columna: string, expresion: string): boolean {
  const punto = expresion.indexOf('.');
  const operador = expresion.slice(0, punto);
  const valor = expresion.slice(punto + 1);
  const actual = fila[columna];
  const comoTexto = actual === null || actual === undefined ? null : String(actual);
  switch (operador) {
    case 'eq':
      return comoTexto === valor;
    case 'neq':
      return comoTexto !== valor;
    case 'is':
      return valor === 'null' ? actual === null || actual === undefined : String(actual) === valor;
    case 'in':
      return valor
        .replace(/^\(|\)$/g, '')
        .split(',')
        .map((v) => v.replace(/^"|"$/g, ''))
        .includes(comoTexto ?? '');
    case 'gt':
      return comoTexto !== null && comoTexto > valor;
    case 'gte':
      return comoTexto !== null && comoTexto >= valor;
    case 'lt':
      return comoTexto !== null && comoTexto < valor;
    case 'lte':
      return comoTexto !== null && comoTexto <= valor;
    default:
      return true; // or=, not., like: se ignoran (devuelven de más, nunca de menos)
  }
}

const PARAMETROS_NO_FILTRO = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

export class SupabaseFalso {
  tablas: Record<string, Fila[]> = {};
  rpcs: Record<string, Rpc> = {};
  /** Peticiones recibidas, para afirmar qué guardó la app. */
  escrituras: { metodo: string; tabla: string; cuerpo: unknown }[] = [];
  sinRespuesta = new Set<string>();
  /** Contraseña que acepta el login falso. */
  clave = 'secreta123';

  constructor(public usuario: UsuarioFalso) {}

  tabla(nombre: string): Fila[] {
    this.tablas[nombre] ??= [];
    return this.tablas[nombre];
  }

  async conectar(page: Page) {
    await page.route(`${SUPABASE_FALSO_URL}/**`, (route) => this.responder(route));
    // Realtime: se acepta la conexión y no se manda nada.
    await page.routeWebSocket(/supabase\.test/, () => {});
  }

  private async responder(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const ruta = url.pathname;
    const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*', ...headers },
        body: body === undefined ? '' : JSON.stringify(body),
      });

    if (request.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
          'access-control-expose-headers': 'content-range',
        },
      });
    }

    if (ruta.startsWith('/auth/v1/token')) {
      const { password } = (request.postDataJSON?.() ?? {}) as { password?: string };
      if (url.searchParams.get('grant_type') === 'password' && password !== this.clave) {
        return json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      }
      return json({
        access_token: jwtFalso(this.usuario),
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'refresh-falso',
        user: usuarioAuth(this.usuario),
      });
    }
    if (ruta.startsWith('/auth/v1/user')) return json(usuarioAuth(this.usuario));
    if (ruta.startsWith('/auth/v1/logout')) return json(undefined, 204);

    if (ruta.startsWith('/rest/v1/rpc/')) {
      const nombre = ruta.slice('/rest/v1/rpc/'.length);
      const args = request.postDataJSON?.() ?? {};
      this.escrituras.push({ metodo: 'RPC', tabla: nombre, cuerpo: args });
      const rpc = this.rpcs[nombre];
      if (!rpc) this.sinRespuesta.add(`rpc ${nombre}`);
      return json(rpc ? rpc(args, this) : null);
    }

    if (ruta.startsWith('/rest/v1/')) return this.responderTabla(route, ruta.slice('/rest/v1/'.length), url, json);

    // Storage: se acepta la subida y se firman URLs falsas (las imágenes no cargan, no importa).
    if (ruta.startsWith('/storage/v1/object/sign/')) {
      const { paths } = (request.postDataJSON?.() ?? {}) as { paths?: string[] };
      const firmar = (path: string) => `${ruta.replace('/storage/v1', '')}/${path}?token=falso`;
      // createSignedUrls (varias rutas) devuelve una lista; createSignedUrl, un objeto.
      if (paths) return json(paths.map((path) => ({ path, signedURL: firmar(path), error: null })));
      return json({ signedURL: `${ruta.replace('/storage/v1', '')}?token=falso` });
    }
    if (ruta.startsWith('/storage/v1/object/') && request.method() === 'POST') {
      this.escrituras.push({ metodo: 'POST', tabla: 'storage', cuerpo: ruta });
      return json({ Key: ruta.replace('/storage/v1/object/', ''), Id: crypto.randomUUID() });
    }

    // Edge Functions y el resto de Storage: respuesta vacía.
    this.sinRespuesta.add(`${request.method()} ${ruta}`);
    return json(ruta.startsWith('/functions/v1/') ? [] : {});
  }

  private responderTabla(
    route: Route,
    nombre: string,
    url: URL,
    json: (body: unknown, status?: number, headers?: Record<string, string>) => Promise<void>,
  ) {
    const request = route.request();
    const headers = request.headers();
    const filas = this.tabla(nombre);
    const filtros = [...url.searchParams.entries()].filter(([clave]) => !PARAMETROS_NO_FILTRO.has(clave));
    const cumple = (fila: Fila) => filtros.every(([columna, expresion]) => cumpleFiltro(fila, columna, expresion));
    const unaSola = (headers['accept'] ?? '').includes('vnd.pgrst.object');
    const devolver = (resultado: Fila[]) => {
      if (!unaSola)
        return json(resultado, 200, { 'content-range': `0-${Math.max(resultado.length - 1, 0)}/${resultado.length}` });
      if (resultado.length === 1) return json(resultado[0]);
      return json(
        {
          code: 'PGRST116',
          message: 'JSON object requested, multiple (or no) rows returned',
          details: null,
          hint: null,
        },
        406,
      );
    };

    switch (request.method()) {
      case 'GET':
      case 'HEAD': {
        let resultado = filas.filter(cumple);
        const orden = url.searchParams.get('order');
        if (orden) {
          const [columna, direccion] = orden.split(',')[0].split('.');
          resultado = [...resultado].sort((a, b) => {
            const x = String(a[columna] ?? '');
            const y = String(b[columna] ?? '');
            return direccion === 'desc' ? y.localeCompare(x) : x.localeCompare(y);
          });
        }
        const limite = url.searchParams.get('limit');
        if (limite) resultado = resultado.slice(0, Number(limite));
        return devolver(resultado);
      }
      case 'POST': {
        const cuerpo = request.postDataJSON();
        const nuevas: Fila[] = (Array.isArray(cuerpo) ? cuerpo : [cuerpo]).map((fila: Fila) => ({
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          ...fila,
        }));
        const conflicto = url.searchParams.get('on_conflict')?.split(',');
        // Como PostgREST, devuelve la fila guardada: en un upsert sobre una que
        // ya existía, con su id de siempre (no el id nuevo de arriba).
        const guardadas = nuevas.map((fila) => {
          const existente = conflicto ? filas.find((f) => conflicto.every((c) => f[c] === fila[c])) : undefined;
          if (existente) return Object.assign(existente, fila, { id: existente.id });
          filas.push(fila);
          return fila;
        });
        this.escrituras.push({ metodo: 'POST', tabla: nombre, cuerpo });
        return devolver(guardadas);
      }
      case 'PATCH': {
        const cuerpo = request.postDataJSON() as Fila;
        const tocadas = filas.filter(cumple);
        for (const fila of tocadas) Object.assign(fila, cuerpo);
        this.escrituras.push({ metodo: 'PATCH', tabla: nombre, cuerpo });
        return devolver(tocadas);
      }
      case 'DELETE': {
        const borradas = filas.filter(cumple);
        this.tablas[nombre] = filas.filter((fila) => !cumple(fila));
        this.escrituras.push({ metodo: 'DELETE', tabla: nombre, cuerpo: null });
        return devolver(borradas);
      }
      default:
        return json({}, 405);
    }
  }
}
