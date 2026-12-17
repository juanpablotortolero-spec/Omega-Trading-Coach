# 0009. Monitoreo (errores y uptime) con Sentry, al final de la lista

- **Estado:** Aceptado
- **Fecha:** 17/12/2026
- **Decidió:** Ricardo
- **Dónde se aplica:** lista de prácticas de `ESTADO_ACTUAL.md`

## Contexto

Estaban pendientes Sentry (errores), PostHog (uso) y un monitoreo de disponibilidad (uptime) que avise si la app deja de responder.

## Decisión

Sentry y PostHog van al final de la lista, y el uptime se hará con el monitor de Sentry cuando se instale.

## Alternativas descartadas

- **UptimeRobot gratis:** cuenta aparte, y su plan gratis no permite cabeceras propias.
- **Un cron de GitHub Actions:** el cron se puede retrasar y gasta minutos de Actions.

## Consecuencias

- Hasta entonces, una caída se nota cuando un usuario la reporta.
- El plan gratis de Sentry incluye 1 monitor de uptime (cada 60 s, aviso por correo), con 1 usuario y avisos solo por correo; monitores extra cuestan US$1/mes (precios vistos el 17/12/2026).
- Los SLO (metas medibles, como el porcentaje de cargas rápidas) quedan para después de Sentry, que es lo que los mide.
