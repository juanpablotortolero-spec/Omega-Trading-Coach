# 0004. «Hoy» es la fecha local del dispositivo

- **Estado:** Aceptado
- **Fecha:** 11/12/2026
- **Decidió:** Ricardo (hallazgo B7 de la auditoría del backend)
- **Dónde se aplica:** `src/lib/calendar.ts` y todos los cálculos de fecha (PR 26)

## Contexto

La auditoría encontró cálculos con `toISOString()`, que usa UTC: en zonas lejos de UTC, una semana o un día se agrupaban en la fecha equivocada (por ejemplo, el domingo anterior).

## Decisión

«Hoy», las semanas y los meses se calculan con la hora local del dispositivo del usuario. No se guarda una zona horaria en `profiles`.

## Alternativas descartadas

- **Guardar la zona horaria del trader en `profiles`:** necesitaba SQL y una decisión de diseño (qué zona usar si el usuario viaja, o si opera con horario de Nueva York desde otra zona).

## Consecuencias

- Sin cambio de base y un solo criterio en toda la app.
- Si el usuario abre la app desde dispositivos con zonas distintas, «hoy» puede cambiar entre ellos.
- Revisar si se agregan cálculos en el servidor (SQL o Edge Functions) que dependan del día del usuario.
