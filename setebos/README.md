# setebos/ — deploy de POST a Setebos

Publica el proyecto en **https://setebos/post/**.

- Frontend: `/var/www/post/dist` (Vite, base `/post/`)
- API: `/var/www/post/server` como servicio `post-api` en `127.0.0.1:4000`
- nginx: `/post/api/` -> `127.0.0.1:4000/api/`, `/post/` -> `dist/`
- Base: PostgreSQL local, db `post`, usuario `post_user`

## Uso

```bash
node setebos/doctor.mjs          # estado del server
node setebos/sync.mjs --dry-run  # muestra que haria
node setebos/sync.mjs            # publica los cambios
```

## Que hace sync.mjs

1. Verifica la conexion SSH y el destino.
2. Sube el codigo con tar (excluye `node_modules`, `dist`, `.git`, `.env`).
3. En el servidor: `pnpm install`, `pnpm run build`, migraciones, `chown`, `systemctl restart post-api`.
4. Valida `/post/api/health` y muestra el log del servicio.

El `.env` del servidor **no se toca**: los secretos viven solo alla (`/var/www/post/.env`, modo 600).
Si cambias variables de entorno, editalas por SSH.

## Flags

`--skip-install`, `--skip-build`, `--no-restart`, `--dry-run`

## Requisitos

- Alias `SETEBOS` en `~/.ssh/config` con clave (acceso root por ahora).
- En el servidor: Node 20 en `/opt/node20`, pnpm, nginx, PostgreSQL.
