// Tests de compararEsquema.mjs: la comparación entre la foto de producción y
// la base que arman las migraciones. Se corren con node --test (job
// "migraciones" del CI).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumirFoto, diferenciasEsquema } from './compararEsquema.mjs';

const foto = {
  tablas: [{ tabla: 'operations', rls: true, columnas: [{ columna: 'id', tipo: 'uuid' }, { columna: 'pnl', tipo: 'numeric' }] }],
  politicas: [{ esquema: 'public', tabla: 'operations', politica: 'own rows', comando: 'SELECT' }],
  funciones: [{ funcion: 'save_journal_operations', argumentos: 'p_entry uuid' }],
  triggers: [{ tabla: 'auth.users', trigger: 'on_auth_user_created' }],
  buckets: [{ bucket: 'journal-screenshots' }],
  realtime: ['public.post_session_responses'],
};

test('resumirFoto convierte la foto en listas de claves comparables', () => {
  assert.deepEqual(resumirFoto(foto), {
    columnas: ['operations.id uuid', 'operations.pnl numeric'],
    rls: ['operations'],
    politicas: ['public.operations "own rows" SELECT'],
    funciones: ['save_journal_operations(p_entry uuid)'],
    triggers: ['auth.users on_auth_user_created'],
    buckets: ['journal-screenshots'],
    realtime: ['public.post_session_responses'],
  });
});

test('sin diferencias cuando la base coincide con la foto', () => {
  assert.deepEqual(diferenciasEsquema(resumirFoto(foto), resumirFoto(foto)), []);
});

test('informa lo que falta en la base y lo que sobra', () => {
  const base = resumirFoto({
    ...foto,
    politicas: [],
    buckets: [{ bucket: 'journal-screenshots' }, { bucket: 'extra' }],
  });
  assert.deepEqual(diferenciasEsquema(resumirFoto(foto), base), [
    'politicas: falta en la base public.operations "own rows" SELECT',
    'buckets: sobra en la base extra',
  ]);
});

test('una categoría ausente en la base cuenta como vacía', () => {
  const base = resumirFoto(foto);
  delete base.realtime;
  assert.deepEqual(diferenciasEsquema(resumirFoto(foto), base), [
    'realtime: falta en la base public.post_session_responses',
  ]);
});
