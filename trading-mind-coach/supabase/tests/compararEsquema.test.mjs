// Tests de compararEsquema.mjs: la comparación entre la foto de producción y
// la base que arman las migraciones. Se corren con node --test (job
// "migraciones" del CI).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumirFoto, diferenciasEsquema } from './compararEsquema.mjs';

const foto = {
  tablas: [
    {
      tabla: 'operations',
      rls: true,
      columnas: [
        { columna: 'id', tipo: 'uuid', default: 'gen_random_uuid()', not_null: true },
        { columna: 'pnl', tipo: 'numeric', default: null, not_null: false },
      ],
      restricciones: [{ nombre: 'operations_pkey', definicion: 'PRIMARY KEY (id)' }],
    },
  ],
  politicas: [
    {
      esquema: 'public',
      tabla: 'operations',
      politica: 'own rows',
      comando: 'SELECT',
      tipo: 'PERMISSIVE',
      roles: ['authenticated'],
      using: '(user_id = auth.uid())',
      with_check: null,
    },
  ],
  funciones: [
    {
      funcion: 'save_journal_operations',
      argumentos: 'p_entry uuid',
      security_definer: true,
      config: ['search_path=public'],
      permisos: '{postgres=X/postgres,authenticated=X/postgres}',
    },
  ],
  triggers: [
    {
      tabla: 'auth.users',
      trigger: 'on_auth_user_created',
      definicion:
        'CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user()',
    },
  ],
  buckets: [{ bucket: 'journal-screenshots', publico: false, limite_bytes: 10485760, tipos_permitidos: ['image/png'] }],
  permisos_tablas: [{ rol: 'anon', tabla: 'operations', privilegios: 'SELECT' }],
  realtime: ['public.post_session_responses'],
};

test('resumirFoto convierte la foto en listas de claves comparables', () => {
  assert.deepEqual(resumirFoto(foto), {
    columnas: ['operations.id uuid not null default gen_random_uuid()', 'operations.pnl numeric'],
    restricciones: ['operations.operations_pkey PRIMARY KEY (id)'],
    rls: ['operations'],
    politicas: [
      'public.operations "own rows" SELECT PERMISSIVE to authenticated using (user_id = auth.uid()) check null',
    ],
    funciones: ['save_journal_operations(p_entry uuid) definer [search_path=public] grants authenticated=X,postgres=X'],
    triggers: [
      'auth.users on_auth_user_created: CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user()',
    ],
    buckets: ['journal-screenshots publico=false limite=10485760 tipos=image/png'],
    permisos_tablas: ['anon operations SELECT'],
    realtime: ['public.post_session_responses'],
    eventos: [],
  });
});

test('el que otorgó un permiso no cuenta: postgres o supabase_admin dan lo mismo', () => {
  const otroOtorgante = {
    ...foto,
    funciones: [{ ...foto.funciones[0], permisos: '{authenticated=X/supabase_admin,postgres=X/supabase_admin}' }],
  };
  assert.deepEqual(diferenciasEsquema(resumirFoto(foto), resumirFoto(otroOtorgante)), []);
});

test('detecta una política que cambió su condición aunque conserve el nombre', () => {
  const abierta = { ...foto, politicas: [{ ...foto.politicas[0], using: 'true' }] };
  assert.equal(diferenciasEsquema(resumirFoto(foto), resumirFoto(abierta)).length, 2);
});

test('detecta un permiso nuevo para anon', () => {
  const masPermisos = {
    ...foto,
    permisos_tablas: [{ rol: 'anon', tabla: 'operations', privilegios: 'SELECT, UPDATE' }],
  };
  assert.deepEqual(diferenciasEsquema(resumirFoto(foto), resumirFoto(masPermisos)), [
    'permisos_tablas: falta en la base anon operations SELECT',
    'permisos_tablas: sobra en la base anon operations SELECT, UPDATE',
  ]);
});

test('sin diferencias cuando la base coincide con la foto', () => {
  assert.deepEqual(diferenciasEsquema(resumirFoto(foto), resumirFoto(foto)), []);
});

test('informa lo que falta en la base y lo que sobra', () => {
  const base = resumirFoto({
    ...foto,
    politicas: [],
    buckets: [...foto.buckets, { bucket: 'extra', publico: true, limite_bytes: null, tipos_permitidos: null }],
  });
  assert.deepEqual(diferenciasEsquema(resumirFoto(foto), base), [
    'politicas: falta en la base public.operations "own rows" SELECT PERMISSIVE to authenticated using (user_id = auth.uid()) check null',
    'buckets: sobra en la base extra publico=true limite=null tipos=null',
  ]);
});

test('una categoría ausente en la base cuenta como vacía', () => {
  const base = resumirFoto(foto);
  delete base.realtime;
  assert.deepEqual(diferenciasEsquema(resumirFoto(foto), base), [
    'realtime: falta en la base public.post_session_responses',
  ]);
});

test('detecta que falta el trigger de evento que activa RLS solo (ensure_rls)', () => {
  const conEvento = {
    ...foto,
    eventos: [
      {
        evento: 'ensure_rls',
        cuando: 'ddl_command_end',
        funcion: 'rls_auto_enable',
        etiquetas: ['SELECT INTO', 'CREATE TABLE'],
        activo: 'O',
      },
    ],
  };
  assert.deepEqual(diferenciasEsquema(resumirFoto(conEvento), resumirFoto(foto)), [
    'eventos: falta en la base ensure_rls ddl_command_end [CREATE TABLE,SELECT INTO] -> rls_auto_enable activo=O',
  ]);
});
