# 0003. Sin conexión con brokers: operaciones y cuentas a mano

- **Estado:** Aceptado
- **Fecha:** 8/12/2026
- **Decidió:** Ricardo
- **Dónde se aplica:** PRs 7 y 8; página Conexiones; CLAUDE.md §1 y §5

## Contexto

Había una integración con Tradovate e importación por CSV, con Edge Functions propias y la tabla `broker_connections`. La API del broker no permite conectarse a las cuentas de las prop firms, que son justo las que operan los usuarios de Omega (motivo confirmado por Ricardo el 17/12/2026), así que la integración no servía para el caso principal.

## Decisión

No hay conexión con brokers. Las operaciones se cargan a mano en el journal, y Conexiones sirve para crear a mano las cuentas de fondeo como réplica de cada cuenta comprada en la prop firm (tipo EVAL/PA, saldo inicial, objetivo, drawdown EOD/trailing/diario).

## Alternativas descartadas

- **Mantener Tradovate y el CSV:** no conecta con cuentas de prop firm; se quitaron las Edge Functions y la tabla en los PRs 7 y 8.

## Consecuencias

- Una sola Edge Function (`economic-calendar`) y sin credenciales de brokers que guardar.
- El usuario tipea cada operación: más trabajo, y el journal depende de que lo haga.
- Revisar si un broker o una prop firm abre una API que dé acceso a esas cuentas.
- Las columnas `broker_source` e `is_auto_synced` de `operations` se conservan porque las usan operaciones viejas importadas.
