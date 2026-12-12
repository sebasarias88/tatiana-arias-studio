# Tatiana Arias Estudio

Agenda, clientas, plata e insumos para Tatiana Arias, más la página pública donde sus clientas separan su cita.
Ver `docs/SPEC.md` y `DESIGN.md`.

## Qué hay

- **Página pública** (`/`): servicios con precios, horario, políticas y reserva en 4 pasos (servicios → día → hora → datos). Solo muestra horas realmente libres, evita dobles reservas, permite agregar la cita al calendario del celular y abre WhatsApp con el mensaje listo.
- **Página de la cita** (`/cita/:token`): la clienta ve su cita, el abono y puede cancelar hasta X horas antes.
- **App de Tatiana** (`/app`): Hoy, Agenda (día, semana, mes, bloqueos), Clientas (ficha, historial, retoques, cumpleaños), Plata (cobros, gastos, ganancia real, meta) y Más (servicios, horario y festivos, reglas, abonos, mensajes de WhatsApp, fidelidad, negocio, instalar, cuenta y copia de seguridad).
- WhatsApp solo con enlaces `wa.me` y el mensaje prellenado: nunca se envía nada automático.

## Arrancar en local

```bash
pnpm install
pnpm db:migrate:local   # crea las tablas y el catálogo inicial en la base D1 local (.wrangler/)
pnpm dev                # http://localhost:5173  ·  /api/health debe responder { ok: true, services: 18 }
```

La primera vez que abras `/app` te pide crear la cuenta de Tatiana (correo y contraseña). No hay registro público: después de eso solo se puede iniciar sesión.

## Publicar en la cuenta de Cloudflare de Tatiana

```bash
pnpm wrangler logout                          # si estabas con otra cuenta
pnpm wrangler login                           # entra con la cuenta de Tatiana
pnpm wrangler d1 create tatiana-arias-studio  # copia el database_id que imprime
# pega ese id en wrangler.jsonc → d1_databases → database_id
pnpm db:migrate                               # crea las tablas en Cloudflare
pnpm run deploy                               # https://tatiana-arias-studio.<subdominio>.workers.dev
```

Opcional (anti-spam en el formulario público): crea un widget de Turnstile en la cuenta de Cloudflare de Tatiana y luego:

```bash
pnpm wrangler secret put TURNSTILE_SECRET_KEY
# y agrega "vars": { "TURNSTILE_SITE_KEY": "<site key>" } en wrangler.jsonc
```

## Pendiente

- Notificaciones push al iPhone (nueva reserva, resumen de la mañana) con Cron Triggers.
- Fotos en R2: galería de trabajos, fotos de cada diseño y comprobantes de abono.
- Insumos (inventario) y lista de espera.
- Dominio propio: después cambiar las URL absolutas de `og:image` y agregar `sitemap.xml`.
