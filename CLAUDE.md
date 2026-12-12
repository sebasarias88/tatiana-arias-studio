# Tatiana Arias Estudio — guía para Claude

Sistema de agenda + página de reservas para Tatiana Arias (manicurista, Armenia, Quindío), la mamá de Sebastián.
**Lee primero `docs/SPEC.md` (qué se construye) y `DESIGN.md` (cómo se ve).**

## Stack
Vite + React 19 + TypeScript + TanStack Router/Query + Tailwind 4 · Cloudflare Worker (`worker/`, solo `/api/*`) · D1 (`migrations/`) · R2 (fotos) · Cron Triggers + Web Push. Todo en la capa gratis de Cloudflare, en la cuenta de Tatiana. Mismo patrón que `lila-gestion`.

## Reglas
- Hablar con Sebastián en **español**; el código, los nombres y los commits van en **inglés**.
- **pnpm** siempre (nunca npm). Nunca `git push`, merge ni PR: Sebastián hace los push. Commits locales sí.
- Ramas: `feat/…`, `fix/…`, `chore/…` desde `develop`. Sugerir siempre el nombre de la rama.
- Antes de un commit: `pnpm typecheck` y `pnpm build` sin errores.
- **WhatsApp:** solo enlaces `wa.me` con el mensaje prellenado. Nunca la API de Meta, bots ni librerías no oficiales: el número de Tatiana no se puede arriesgar.
- Mobile-first (iPhone, PWA instalada), correcto también en escritorio.
- Estados de carga en cada botón que haga peticiones, esqueletos en las listas, sin `<select>` nativo, sin código muerto.
- Fechas: guardar en UTC ISO y mostrar en America/Bogota. Dinero: enteros en pesos.
- Explicar el porqué de los cambios de seguridad e infraestructura: Sebastián está aprendiendo.
