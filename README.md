# POST

Portal de Soporte TI: frontend React + Vite, API Fastify, PostgreSQL propio e integracion
de **solo lectura** con Zabbix.

## Requisitos

- Node.js 20 o superior (probado con Node 24).
- pnpm.
- PostgreSQL con permiso para crear el esquema.
- Acceso a la API de Zabbix con un token de solo lectura.

## Puesta en marcha

```bash
pnpm install
cp .env.example .env      # completar DATABASE_URL, Zabbix e INITIAL_ADMIN_*
pnpm run db:migrate
pnpm run dev:all
```

- Frontend: http://localhost:3000
- API: http://localhost:4000
- Health: http://localhost:4000/api/health

En el primer arranque, si no existe ningun administrador activo, se crea uno con
`INITIAL_ADMIN_USERNAME` / `INITIAL_ADMIN_PASSWORD`. Ingresar, cambiar la clave y
quitar `INITIAL_ADMIN_PASSWORD` del entorno. No hay claves fijas en el repositorio.

## Scripts

| Script | Descripcion |
| --- | --- |
| `pnpm run dev` | Frontend Vite en el puerto 3000. |
| `pnpm run server` | API con `.env`. |
| `pnpm run dev:all` | Frontend y API juntos. |
| `pnpm run db:migrate` | Aplica las migraciones versionadas. |
| `pnpm run build` | Typecheck y build de produccion. |
| `pnpm run test` | Pruebas de backend con PostgreSQL real (requiere `DATABASE_URL`). |
| `pnpm run lint` | ESLint. |

## Documentacion

- [Autenticacion, usuarios y permisos](docs/AUTENTICACION-Y-PERMISOS.md): arquitectura,
  modelo de datos, permisos, endpoints protegidos, puesta en marcha y pruebas.
- [CONTEXTO.md](docs/CONTEXTO.md): contexto funcional del portal.

## Seguridad

- Sesiones con cookie HttpOnly y CSRF en mutaciones.
- Permisos deny-by-default validados en el backend; el rol administrador tiene acceso total.
- Sitios autorizados separados de la seleccion visual; sin IDOR por codigo o ID.
- Auditoria de operaciones sensibles sin guardar claves ni tokens.
- La integracion con Zabbix no escribe datos.
