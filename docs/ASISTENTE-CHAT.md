# Asistente con shell (chat de POST)

Chat dentro de la aplicacion, con sesiones persistidas en PostgreSQL, que puede
ejecutar comandos en SETEBOS. Se entra desde la barra lateral (icono Asistente)
y requiere el permiso `assistant.use` (el rol superadmin lo tiene por defecto).

## Como funciona

1. El frontend crea la sesion y envia el mensaje (`POST /api/chat/sessions/:id/messages`).
2. La API guarda el mensaje del usuario y un mensaje del asistente en estado
   `pending`, y responde `202` de inmediato.
3. En segundo plano (`server/assistant.js`) el turno se resuelve contra el
   gateway compatible con OpenAI: si el modelo responde con un bloque
   ```sh ... ```, el backend lo ejecuta (`server/shell.js`) y le devuelve la
   salida, hasta un maximo de `CHAT_MAX_STEPS` comandos.
4. La UI consulta el estado del mensaje cada ~2s mientras sigue `pending` y
   muestra los comandos ejecutados con su salida.

No se usa streaming: cada turno se guarda completo, asi que sobrevive a un
refresh y no depende de timeouts del proxy.

## Configuracion

Variables en `.env` (ver `.env.example`):

| Variable | Uso |
| --- | --- |
| `AI_BASE_URL` / `AI_API_KEY` / `AI_MODEL` | Gateway y modelo (mismo que servers_monitoring). |
| `AI_VALIDATE_CERTS` | `false` para el certificado self-signed del gateway interno. |
| `CHAT_ENABLED` | `false` desactiva el chat y sus rutas. |
| `CHAT_MAX_STEPS` | Comandos por consulta (por defecto 4). |
| `CHAT_COMMAND_TIMEOUT_MS` | Tiempo limite por comando (120s). |
| `CHAT_MAX_OUTPUT_CHARS` | Recorte de la salida mostrada (8000). |

## Permisos en el sistema

Los comandos corren como `www-data` (usuario de `post-api`) con `cwd=/var/www/post`.
Para lo que necesita root hay reglas acotadas en `/etc/sudoers.d/post-assistant`:

- `/usr/local/bin/post-deploy-now` (publicar: git pull, build, migraciones, restart)
- `systemctl restart post-api`, `status`, `is-active`
- `systemctl restart|reload nginx`, `nginx -t`
- `journalctl -u post-api`, `tail` del log de deploy

## Publicar desde el chat

Pedir "publica" dispara `sudo /usr/local/bin/post-deploy-now`, que lanza el
deploy como unidad systemd propia (`post-deploy-<epoch>`). Esa unidad reinicia
`post-api`, o sea que el turno del chat se corta: el asistente avisa que el
deploy quedo lanzado y el progreso se sigue en `/var/log/post-deploy.log`
(visible tambien desde la UI con `tail`).

## Auditoria

- `chat_sessions`, `chat_messages` (migracion `008_chat.sql`).
- `chat_commands`: cada comando ejecutado, con codigo de salida y duracion.
- Borrar una sesion queda registrado en `audit_log` (`chat.session_delete`).

## Seguridad

El chat ejecuta comandos con los permisos del servicio, de modo que quien tenga
`assistant.use` puede operar el servidor. Mantener el permiso restringido a
administradores y el gateway con una clave propia.

## Configuracion del servicio (SETEBOS)

Fuera del repositorio, en el servidor:

- `/etc/sudoers.d/post-assistant`: comandos acotados que `www-data` puede correr como root.
- `/etc/systemd/system/post-api.service.d/assistant.conf`: `NoNewPrivileges=false` y
  `ProtectSystem=no`. Sin eso, `sudo` falla dentro del servicio ("the no new privileges
  flag is set") y el asistente no puede publicar ni tocar archivos fuera de `/var/www/post`.

Replicar ambos archivos al mover POST a otro servidor.
