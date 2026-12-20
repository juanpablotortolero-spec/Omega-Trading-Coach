// Se carga antes de los tests (`node --import`, ver package.json). Fija la
// configuración de fast-check para los tests de propiedades
// (src/lib/*.propiedades.test.ts).
//
// Por qué una semilla fija: un test tiene que dar el mismo resultado cada vez
// que se corre. Con una semilla al azar, un fallo podría aparecer en una
// corrida y desaparecer en la siguiente, y quien lo ve (una persona o Claude)
// no sabría si es un bug real o mala suerte. Para explorar otros casos a
// propósito: FC_SEED=123 npm test (o FC_SEED=random). Si una semilla encuentra
// un fallo, fast-check imprime el contraejemplo más simple: ese caso se copia
// como test de ejemplo fijo en el archivo del módulo.
import * as fc from 'fast-check';

const SEMILLA_POR_DEFECTO = 20261220;
const CORRIDAS_POR_PROPIEDAD = 300;

const pedida = process.env.FC_SEED;
const seed =
  pedida === 'random' ? Date.now() : pedida !== undefined && pedida !== '' ? Number(pedida) : SEMILLA_POR_DEFECTO;

if (!Number.isInteger(seed)) {
  throw new Error(`FC_SEED tiene que ser un entero o "random"; llegó "${pedida}".`);
}

fc.configureGlobal({ seed, numRuns: CORRIDAS_POR_PROPIEDAD });
