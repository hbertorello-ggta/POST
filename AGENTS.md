# POST — notas para agentes

App de monitoreo/soporte TI. Frontend React + Vite (`src/`), API Fastify (`server/`), PostgreSQL.

## Deploy a produccion

Produccion corre en **Setebos**: https://setebos/post/

```bash
pnpm deploy:setebos          # sube el codigo, build, migraciones, restart y health check
pnpm deploy:setebos:check    # diagnostico del servidor
```

Cuando el usuario diga "publicá", "deployá", "sincronizá" o "subí los cambios al server",
corre `pnpm deploy:setebos` desde la raiz del proyecto. Tarda ~1 minuto.

Detalles:
- Servidor: `ssh SETEBOS` (alias en `~/.ssh/config`, clave ed25519, root).
- Remoto: `/var/www/post` — servicio systemd `post-api` (Node 20 en `/opt/node20`, `127.0.0.1:4000`).
- nginx: `/post/` -> `dist/`, `/post/api/` -> `127.0.0.1:4000/api/`.
- El `.env` del servidor no se sube ni se pisa; los secretos viven solo alla.
- Base: PostgreSQL local `post` / usuario `post_user`.

## Versiones

Version en `package.json` + tag `vX.Y.Z`. Se publica con `pnpm release <patch|minor|major>`
(commit, tag y push). Build sella `build-info.json`; `/api/health` devuelve
`build: { version, commit, env }` y la sidebar lo muestra. QAS = local, PROD = Setebos.
Detalle: `docs/VERSIONES.md`.

## Base URL para la API en el cliente

Vite compila con `base: '/post/'` en produccion. Usa `apiUrl('/api/...')` de `src/lib/api.ts`
para que las llamadas funcionen bajo el subpath; no escribas `'/api/...'` crudo en `fetch`.

## Notas

- No commitees `.env` ni claves.
- Si agregas rutas de nginx nuevas, hace falta un paso manual por SSH (`nginx -t && systemctl reload nginx`).

## Autenticacion contra Active Directory

- Cliente LDAP en `server/ad.js` (simple bind `usuario@AD_DOMAIN`, failover TUTTLE -> DANIEL).
- Usuarios con `auth_provider = 'ad'` validan contra el dominio; no tienen hash local y no
  se les puede cambiar ni resetear la clave desde POST.
- Errores: credenciales rechazadas -> 401; todos los DCs caidos -> 503.
- Detalle, diagnostico y variables: `docs/AUTENTICACION-Y-PERMISOS.md` (secciones 2.6 y 8).

## Asistente (chat con shell)

- Backend: `server/assistant.js` (turno contra el gateway), `server/shell.js` (ejecucion),
  rutas `/api/chat/*` en `server/app.js`, migracion `server/migrations/008_chat.sql`.
- Frontend: `src/components/chat/ChatView.tsx` + cliente `src/lib/chat.ts`; se entra desde
  la seccion "Asistente" de la barra lateral (permiso `assistant.use`).
- Los turnos se resuelven fuera del request (mensaje `pending` + polling), no hay streaming.
- Detalles y variables de entorno: `docs/ASISTENTE-CHAT.md`.
