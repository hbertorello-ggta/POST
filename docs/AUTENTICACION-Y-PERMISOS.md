# Autenticación, usuarios y permisos — POST

Documento técnico del sistema de usuarios, autenticación, autorización y topologías
compartidas. Describe la arquitectura, el modelo de datos, los permisos, los endpoints
protegidos, la puesta en marcha y las pruebas automáticas.

Estado: implementado sobre el código real y verificado con typecheck, build de producción
y 59 pruebas automatizadas (7 archivos, PostgreSQL real y Zabbix simulado).

---

## 1. Alcance

- Login, logout y sesiones con cookie HttpOnly.
- Contraseñas locales con hash seguro (scrypt) y validación de fortaleza.
- Arquitectura de identidad preparada para Active Directory sin simularlo.
- Registro central y explícito de permisos, sincronizado con PostgreSQL.
- Roles extensibles (admin y user) con administrador de acceso total.
- Panel **Configuración → Usuarios y permisos**: alta/edición/baja, reset de clave,
  asignación de permisos individuales por módulo y autorización de sitios.
- Separación entre **sitios autorizados** (acceso) y **selección visual** (preferencia).
- Topología única y compartida por sitio, con permisos de ver/editar.
- Aplicación deny-by-default en el backend, identidad tomada de la sesión (nunca del cliente).
- Auditoría de operaciones sensibles sin guardar claves, hashes ni tokens.
- Protección del último administrador activo en backend y base de datos.

La integración con Zabbix sigue siendo **de solo lectura**: no se modificó su contrato ni
se agregaron escrituras hacia Zabbix.

---

## 2. Arquitectura de autenticación

### 2.1 Módulos del backend

| Archivo | Responsabilidad |
| --- | --- |
| `server/config.js` | Configuración por variables de entorno (sesión, cookies, throttling, admin inicial). |
| `server/passwords.js` | Hash/verificación scrypt, validación de claves, verificación señuelo anti-enumeración. |
| `server/auth.js` | Cookies, sesiones, CSRF, same-origin, permisos efectivos, throttling y auditoría. |
| `server/permissions.js` | Registro central de permisos y sincronización con PostgreSQL. |
| `server/access.js` | Verificación de sitio/host/item contra la sesión (anti-IDOR). |
| `server/bootstrap.js` | Administrador inicial por variables de entorno y adopción de datos heredados. |
| `server/app.js` | Construcción de Fastify y todas las rutas con sus guardas. |
| `server/index.js` | Arranque real: pool, Zabbix, migraciones, bootstrap y escucha. |
| `server/migrate.js` | Migraciones versionadas reutilizables (tests y producción). |

`buildApp({ pool, zabbix, config, logger })` permite tests aislados sin abrir puertos.

### 2.2 Identidad separada del mecanismo

La tabla `users` guarda `auth_provider` (`local`) y `external_id`, con índice
único `(auth_provider, external_id)` cuando `external_id` no es nulo. Esto permite
incorporar Active Directory más adelante sin tocar permisos, auditoría ni sesiones: se
validaría la credencial contra AD y se haría upsert del usuario por su identificador externo.
**No existe una integración AD simulada**: hoy solo se implementa el proveedor local.

### 2.3 Contraseñas

- scrypt con N=16384, r=8, p=1, clave derivada de 64 bytes y sal aleatoria de 16 bytes.
- Formato autocontenido `scrypt$N$r$p$sal$hash`, lo que permite migrar parámetros sin
  invalidar claves existentes.
- Comparación en tiempo constante (`timingSafeEqual`); un hash corrupto equivale a clave
  inválida y nunca lanza una excepción hacia el cliente.
- Validación: 10 a 200 caracteres, con letras y números.
- Si el usuario no existe se ejecuta una verificación señuelo para reducir la enumeración
  por diferencias de tiempo.

### 2.4 Sesiones y CSRF

- Token de sesión de 32 bytes (base64url). En la base solo se guarda su SHA-256
  (`sessions.token_hash`), nunca el token en claro.
- Cookie `post_session`: `HttpOnly`, `Path=/`, `SameSite=Lax` y `Secure`
  cuando `COOKIE_SECURE=true` o `NODE_ENV=production`. Vencimiento según
  `SESSION_TTL_HOURS` (12 por defecto).
- Cada sesión tiene su propio token CSRF; toda petición mutante (POST/PUT/PATCH/DELETE)
  debe enviarlo en `X-CSRF-Token`. Si viene cabecera `Origin`, su hostname debe coincidir
  con el de `Host` o `X-Forwarded-Host` (bloqueo de CSRF de origen cruzado; se ignora el
  puerto para permitir frontend y API en puertos distintos).
- Si hay un proxy delante, debe **conservar el Host del navegador** (`proxy_set_header Host
  $host` en nginx, `changeOrigin: false` en Vite) o enviar `X-Forwarded-Host`. Si lo
  reescribe a otro host, las mutaciones se rechazan con 403 "Origen de la peticion no permitido".
- `last_seen_at` se actualiza como máximo cada 5 minutos para no escribir en cada request.
- Una sesión de un usuario desactivado, vencida o inexistente se elimina y devuelve 401.
- Cambiar la propia clave o resetearla desde administración invalida las demás sesiones.

### 2.5 Throttling de login

En memoria por proceso, clave `ip|usuario`: 5 intentos fallidos en 15 minutos bloquean
15 minutos (HTTP 429). Un login exitoso limpia el contador. El mensaje de error es siempre
genérico ("Usuario o clave incorrectos") para no revelar si el usuario existe o está
deshabilitado.

---

## 3. Autorización

### 3.1 Deny-by-default

Un hook global `onRequest` resuelve la sesión y exige autenticación en **todas** las
rutas salvo cuatro excepciones explícitas:

- `GET /api/health`
- `POST /api/auth/login`
- `GET /api/auth/session` (devuelve `{ authenticated: false }` sin sesión)
- `POST /api/auth/logout`

Cada ruta declara además el permiso que exige. La identidad y los sitios siempre salen de
la sesión del servidor; el cliente no puede enviar un ID de usuario ni un sitio "activo"
que el backend acepte como verdad.

### 3.2 Roles y permisos

- `admin` tiene `is_superadmin = true`: acceso total y automático, incluidos permisos
  nuevos del registro y sitios que se creen en el futuro.
- `user` parte sin permisos: lo no asignado está denegado. Un permiso nuevo del registro
  **no** se concede automáticamente a los usuarios normales.
- El rol es extensible: se pueden agregar filas a `roles` y `role_permissions`. La
  asignación individual (`user_permissions`) es la vía principal.
- Los permisos efectivos de un usuario normal son la unión de permisos individuales y de
  rol, siempre que el permiso exista y esté activo en el registro.

### 3.3 Registro central de permisos

`server/permissions.js` es la única fuente de verdad. Al arrancar (y en cada migración)
`syncPermissions` hace upsert de los metadatos y marca `is_active = false` para los
códigos que ya no están en el registro. **Nunca borra** filas de `permissions` ni
asignaciones: se preservan el historial y las referencias. Si un permiso reaparece, se
reactiva. Ningún permiso se infiere de rutas o menús.

### 3.4 Sitios autorizados vs. selección visual

Son dos conceptos distintos:

| Concepto | Tabla / campo | Quién lo administra | Efecto |
| --- | --- | --- | --- |
| Acceso autorizado | `user_sites` | Administrador (`permissions.manage`) | Define qué sitios puede ver el usuario. |
| Selección visual | `user_settings` (`selected_sites` / `monitoring_config.enabledSites`) | El propio usuario con `monitoring.sites.select` | Recorta la vista a un subconjunto de sus sitios autorizados. |

Reglas aplicadas en el backend:

- Los sitios devueltos por `GET /api/sites` y `GET /api/me/sites` se filtran por
  `user_sites` (el administrador ve todos).
- `PUT /api/me/sites` y `PUT /api/me/config` validan que la selección sea subconjunto
  de los sitios autorizados; si no lo es, responden 403 y no guardan nada.
- Sin `monitoring.sites.select`, la selección entrante se ignora y se conserva el conjunto
  autorizado completo (el usuario no puede ampliar ni reducir su alcance).
- Todo endpoint con `:code` de sitio, `:hostid` o listas de `itemIds` verifica la
  autorización real: no alcanza con ocultar la opción en la UI. Un sitio ajeno devuelve 403,
  incluso conociendo el código o el ID.

### 3.5 Topologías compartidas

- Tabla `site_topologies` con `site_code` como clave primaria: **una topología por
  sitio**, compartida por todos los usuarios autorizados.
- `GET /api/sites/:code/topology` exige `topology.view`.
- `PUT` y `DELETE /api/sites/:code/topology` exigen `topology.edit` y autorización
  sobre el sitio.
- Los cambios de un usuario son visibles para el resto; la edición es cooperativa y el
  último guardado gana (no hay bloqueo optimista en esta versión).
- Sin topología guardada, `GET` responde `200` con `persisted: false` y no inventa
  datos por usuario.
- La migración 007 renombra la tabla previa a `site_topologies_legacy` y crea la nueva,
  preservando las filas anteriores.

### 3.6 Auditoría

`audit_log` registra, como mínimo:

| Acción | Cuándo |
| --- | --- |
| `auth.login` | Login exitoso y fallido (con `success`). |
| `auth.logout` | Cierre de sesión. |
| `auth.password_change` | Cambio de clave propio. |
| `user.create` / `user.update` / `user.deactivate` | Altas, ediciones y bajas. |
| `user.permissions_update` | Reemplazo de permisos individuales. |
| `user.site_access_update` | Reemplazo de sitios autorizados. |
| `user.password_reset` | Reset administrativo de clave. |
| `topology.update` / `topology.delete` | Modificación de topología por sitio. |

`details` contiene solo metadatos (códigos, nombres, cantidades). Nunca se guardan
contraseñas, hashes, tokens de sesión ni tokens CSRF. La escritura de auditoría no puede
tumbar la operación principal: si falla, se registra el error y la operación continúa.

La consulta `GET /api/admin/audit` exige `audit.view` y admite `limit` y `action`.

---

## 4. Base de datos

### 4.1 Tablas

| Tabla | Contenido |
| --- | --- |
| `roles` | Roles y bandera `is_superadmin`. |
| `users` | Identidad, proveedor, hash local, rol, estado, cambio obligatorio. |
| `sessions` | Hash del token, CSRF, vencimiento, IP, user-agent, último acceso. |
| `permissions` | Registro sincronizado (código, etiqueta, módulo, sección, acción, activo). |
| `role_permissions` | Permisos por rol (extensible). |
| `user_permissions` | Permisos individuales (asignación principal). |
| `user_sites` | Sitios autorizados por usuario, con posición. |
| `user_settings` | Preferencias por usuario (incluye selección visual de sitios). |
| `host_config` | Configuración por host y usuario (renombre, categoría, criticidad). |
| `audit_log` | Trazabilidad de operaciones sensibles. |
| `site_topologies` | Topología compartida por sitio (PK `site_code`). |

Se conservan `user_sites_legacy`, `host_config_legacy`, `user_settings_legacy` y
`site_topologies_legacy` con los datos previos a la migración, para auditoría o rollback.

### 4.2 Migraciones

| Archivo | Contenido |
| --- | --- |
| `001_init.sql` … `005_site_topologies.sql` | Esquema previo, conservado. |
| `006_auth_permissions.sql` | Roles, usuarios, sesiones, permisos, auditoría, tablas por usuario y trigger del último admin. |
| `006_auth_permissions.down.sql` | Reversión de 006. |
| `007_shared_topologies.sql` | Tabla de topología compartida por sitio y renombre de la anterior. |
| `007_shared_topologies.down.sql` | Reversión de 007. |

Aplicar: `pnpm run db:migrate` (usa `DATABASE_URL`). Revertir: ejecutar el `.down.sql`
correspondiente en orden inverso (007 y luego 006). **La reversión elimina las tablas nuevas**:
hacer backup antes en producción.

### 4.3 Protección del último administrador

Un trigger PL/pgSQL sobre `users` impide que una actualización o borrado deje cero
administradores activos (rol con `is_superadmin`). Además del chequeo en la API, la base
lanza la excepción `P0001`, que la API traduce a HTTP 409. El usuario técnico
`legacy.default` es inmutable desde la API.

---

## 5. Registro de permisos

| Código | Etiqueta | Módulo / sección |
| --- | --- | --- |
| `monitoring.dashboard.view` | Ver dashboard operativo | Monitoreo / Dashboard |
| `monitoring.sites.view` | Ver catálogo de sitios | Monitoreo / Sitios |
| `monitoring.sites.select` | Elegir sitios a monitorear | Monitoreo / Sitios |
| `monitoring.hosts.view` | Ver hosts y categorías | Monitoreo / Hosts |
| `monitoring.hosts.configure` | Ajustar hosts | Monitoreo / Hosts |
| `monitoring.scope.configure` | Configurar alcance | Monitoreo / Alcance |
| `monitoring.telemetry.view` | Ver telemetría e histórico | Monitoreo / Telemetría |
| `topology.view` | Ver topología del sitio | Topología / Topología |
| `topology.edit` | Editar topología del sitio | Topología / Topología |
| `catalog.sites.manage` | Administrar sitios | Catálogo / Sitios |
| `catalog.categories.manage` | Administrar categorías | Catálogo / Categorías |
| `settings.view` | Acceder a configuración | Configuración / General |
| `settings.integrations.view` | Ver integraciones | Configuración / Integraciones |
| `users.view` | Ver usuarios | Administración / Usuarios |
| `users.manage` | Administrar usuarios | Administración / Usuarios |
| `permissions.manage` | Administrar permisos | Administración / Permisos |
| `audit.view` | Ver auditoría | Administración / Auditoría |

Los permisos nuevos se agregan una sola vez en `server/permissions.js` y aparecen
automáticamente en la UI y en la base al sincronizar. El administrador los obtiene sin
asignación; los usuarios normales no.

---

## 6. Endpoints y protección

### Públicos / de sesión

| Método y ruta | Acceso |
| --- | --- |
| `GET /api/health` | Público (estado de base y Zabbix). |
| `POST /api/auth/login` | Público, con throttling. |
| `GET /api/auth/session` | Público; responde si hay sesión. |
| `POST /api/auth/logout` | Sesión + CSRF. |
| `POST /api/auth/password` | Sesión + CSRF. |
| `GET/PUT /api/me/sites` | Sesión; `PUT` exige `monitoring.sites.select`. |
| `GET/PUT /api/me/config` | Sesión; `PUT` exige `monitoring.scope.configure`. |

### Monitoreo

| Ruta | Permiso |
| --- | --- |
| `GET /api/sites` | `monitoring.sites.view` |
| `GET /api/sites/:code/hosts` | `monitoring.hosts.view` + sitio autorizado |
| `PUT/DELETE /api/hosts/:hostid/config` | `monitoring.hosts.configure` + host autorizado |
| `GET /api/categories` | `monitoring.hosts.view` |
| `GET /api/zabbix/dashboard` | `monitoring.dashboard.view` |
| `GET /api/hosts/:hostid/telemetry` y `/history` | `monitoring.telemetry.view` + host autorizado |
| `POST /api/zabbix/items/values` | `monitoring.telemetry.view` + items autorizados |

### Topología

| Ruta | Permiso |
| --- | --- |
| `GET /api/sites/:code/topology` | `topology.view` + sitio autorizado |
| `PUT/DELETE /api/sites/:code/topology` | `topology.edit` + sitio autorizado |

### Catálogo

| Ruta | Permiso |
| --- | --- |
| `POST/PUT/DELETE /api/sites` | `catalog.sites.manage` |
| `POST/PUT/DELETE /api/categories` | `catalog.categories.manage` |

### Administración

| Ruta | Permiso |
| --- | --- |
| `GET /api/admin/users` | `users.view` |
| `POST /api/admin/users` | `users.manage` (+ `permissions.manage` si asigna accesos) |
| `PUT /api/admin/users/:id` | `users.manage` |
| `POST /api/admin/users/:id/password` | `users.manage` |
| `PUT /api/admin/users/:id/permissions` | `permissions.manage` |
| `PUT /api/admin/users/:id/sites` | `permissions.manage` |
| `GET /api/admin/permissions` | `users.view` |
| `GET /api/admin/sites` | `users.view` |
| `GET /api/admin/audit` | `audit.view` |

Reglas adicionales del panel:

- Solo un superadministrador crea o modifica administradores.
- Un gestor sin `permissions.manage` no puede crear usuarios con permisos o sitios.
- Nadie puede cambiar sus propios permisos, sus propios sitios, su propio rol ni
  desactivarse a sí mismo (HTTP 409).
- El usuario técnico del sistema no se puede editar.

---

## 7. Frontend

| Archivo | Función |
| --- | --- |
| `src/lib/api.ts` | Cliente central: `credentials: 'same-origin'`, cabecera CSRF en mutaciones, `ApiError` y evento `post:session-expired` ante 401. |
| `src/lib/auth.tsx` | `AuthProvider` y `useAuth`: sesión, `login`, `logout`, `changePassword`, `refresh`, `can`, `canSite`. |
| `src/components/auth/AuthGate.tsx` | Pantalla de login acorde al diseño existente y bloqueo de la app sin sesión. |
| `src/components/settings/UsersPermissionsTab.tsx` | Panel de usuarios, permisos, sitios y auditoría. |
| `src/components/settings/PermissionMatrix.tsx` | Matriz por módulo con "seleccionar todo". |
| `src/components/settings/UserFormModal.tsx` | Alta/edición, rol, estado y reseteo de clave. |
| `src/components/settings/AuditLogPanel.tsx` | Consulta del registro de auditoría. |

- Ante un 401 en una ruta que no es de autenticación se emite `post:session-expired` y
  el proveedor limpia la sesión y vuelve al login.
- El menú y las acciones se filtran por permisos; el backend vuelve a validar cada llamada.
- Se eliminó el selector ficticio de perfil (`currentProfile`): la identidad sale de la
  sesión real.
- El panel **Configuración → Usuarios y permisos** aparece con `users.view`; la pestaña
  de alcance de monitoreo queda en solo lectura sin `monitoring.scope.configure`.

---

## 8. Configuración

| Variable | Uso | Valor por defecto |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL de POST. | — (obligatoria) |
| `PORT` / `HOST` | Escucha del servidor. | `4000` / `0.0.0.0` |
| `SESSION_TTL_HOURS` | Duración de la sesión. | `12` |
| `COOKIE_SECURE` | Fuerza `Secure` en la cookie. | true en producción |
| `COOKIE_SAMESITE` | Política SameSite. | `Lax` |
| `LOGIN_MAX_ATTEMPTS` | Intentos antes del bloqueo. | `5` |
| `LOGIN_WINDOW_MINUTES` | Ventana de conteo. | `15` |
| `LOGIN_LOCK_MINUTES` | Duración del bloqueo. | `15` |
| `INITIAL_ADMIN_USERNAME` | Usuario del admin inicial. | — |
| `INITIAL_ADMIN_PASSWORD` | Clave del admin inicial. | — |
| `INITIAL_ADMIN_DISPLAY_NAME` | Nombre visible. | `Administrador` |
| `INITIAL_ADMIN_EMAIL` | Correo opcional. | — |
| `ZABBIX_*` | Conexión de solo lectura a Zabbix. | Ver `.env.example` |

No hay claves fijas en el repositorio. `.env` no se versiona.

---

## 9. Puesta en marcha

1. Instalar dependencias: `pnpm install`.
2. Copiar `.env.example` a `.env` y completar `DATABASE_URL`, Zabbix y, solo para
   el primer arranque, `INITIAL_ADMIN_*`.
3. Aplicar migraciones: `pnpm run db:migrate`.
4. Arrancar la API: `pnpm run server`. Si no hay ningún administrador activo, se crea el
   admin inicial con `must_change_password = true`; si faltan las variables, se avisa y no
   se crea nada.
5. Ingresar con ese usuario, cambiar la clave de inmediato y **quitar
   `INITIAL_ADMIN_PASSWORD`** del entorno.
6. Producción: `NODE_ENV=production` (cookie `Secure`), HTTPS obligatorio, base con
   usuario de privilegio mínimo y backups antes de migrar.

La creación del admin inicial es idempotente: si ya existe un administrador activo no se crea
otro ni se modifica su clave. Los datos del antiguo usuario técnico `default` se reasignan
al primer administrador (sitios, configuración por host y preferencias) preservando la
información.

---

## 10. Pruebas

Ejecutar: `pnpm run test`. Requiere `DATABASE_URL` (o `TEST_DATABASE_URL`) con permiso
para crear esquemas. Cada archivo crea un esquema `post_test_<aleatorio>`, aplica todas las
migraciones y lo elimina al terminar, por lo que los archivos pueden correr en paralelo sin
pisarse. Zabbix se reemplaza por un doble de prueba; no se contacta el Zabbix real.

Resultado actual: **59 pruebas, 0 fallos**, más `tsc --noEmit` y `pnpm run build` correctos.

| Archivo | Pruebas | Cobertura |
| --- | --- | --- |
| `server/auth.test.js` | 12 | Health público, 401 sin sesión, login inválido/deshabilitado genérico, cookie HttpOnly/SameSite/CSRF, sesión válida y vencida, logout, CSRF y origen cruzado, cambio de clave y cierre de otras sesiones, throttling, auditoría sin secretos, rol admin. |
| `server/admin.test.js` | 11 | Permisos del panel, validación y unicidad, límites de gestor vs. admin, edición/desactivación/reactivación, bloqueo de autoescalada, reemplazo de permisos y sitios, reset de clave, inmutabilidad del usuario técnico, trigger del último admin, auditoría. |
| `server/permissions.test.js` | 8 | Deny-by-default, admin total, permiso único y sitio autorizado, IDOR de sitios/hosts/items, selección visual sin ampliar acceso, configuración de alcance, permisos retirados/reactivados sin borrar asignaciones, registro sincronizado. |
| `server/topology.test.js` | 7 | Sin topología persistida, view vs. edit, topología única compartida entre usuarios, sitio ajeno bloqueado, validación de payload y código, último cambio gana, borrado y auditoría. |
| `server/bootstrap.test.js` | 4 | Sin admin/variables no crea nada, validación, creación con scrypt y cambio obligatorio, adopción idempotente de datos heredados. |
| `server/classify.test.js` y `server/zabbixData.test.js` | 17 | Pruebas previas de clasificación y datos de Zabbix, mantenidas en verde. |

Escenarios de seguridad cubiertos: acceso directo a endpoints sin permiso, manipulación de
IDs y códigos de sitio, escalada por el propio usuario, creación de administradores por un
gestor, CSRF, origen cruzado, sesión vencida, usuario desactivado y último administrador.

---

## 11. Limitaciones conocidas

- **Active Directory**: la arquitectura queda preparada (`auth_provider` + `external_id`),
  pero no hay integración real ni simulación. Requiere definir el flujo de validación y el
  mapeo de identidades.
- **Reset de clave**: es administrativo, no por correo. No hay infraestructura de envío en el
  proyecto y no se agregó una dependencia externa.
- **Throttling**: en memoria y por proceso. Con varias instancias hace falta un almacén
  compartido (Redis o tabla en PostgreSQL).
- **Topología**: edición cooperativa sin bloqueo optimista; el último guardado gana. No hay
  resolución de conflictos en la UI.
- **Verificación con Zabbix real**: los tests usan un doble; la integración de solo lectura no
  se ejercitó contra un Zabbix en vivo en esta tarea.
- **`pnpm run lint`**: el proyecto ya tenía 33 advertencias y un error de parseo en
  `src/lib/topologyStorage_backup.ts` (archivo binario versionado), por lo que
  `--max-warnings 0` no pasa. Se corrigió además la referencia a `eslint-plugin-react`,
  que no estaba instalado y rompía el arranque de ESLint; los archivos nuevos no agregan
  advertencias.

---

## 12. Archivos principales

Nuevos:

- Backend: `server/app.js`, `server/auth.js`, `server/passwords.js`,
  `server/permissions.js`, `server/access.js`, `server/bootstrap.js`.
- Migraciones: `server/migrations/006_auth_permissions.{sql,down.sql}` y
  `server/migrations/007_shared_topologies.{sql,down.sql}`.
- Frontend: `src/lib/api.ts`, `src/lib/auth.tsx`, `src/components/auth/AuthGate.tsx`,
  `src/components/settings/{UsersPermissionsTab,PermissionMatrix,UserFormModal,AuditLogPanel}.tsx`,
  `src/components/settings/userAdminTypes.ts`.
- Tests: `server/testSupport.js`, `server/{auth,admin,permissions,topology,bootstrap}.test.js`.

Modificados: `server/config.js`, `server/index.js`, `server/migrate.js`,
`src/App.tsx`, `src/main.tsx`, `Navbar.tsx`, `GlassSidebar.tsx`,
`SettingsView.tsx`, `MonitoringScopeTab.tsx`, `SiteDetailView.tsx`,
`NetworkTopologyView.tsx`, `src/lib/zabbixApi.ts`, `package.json`,
`pnpm-workspace.yaml`, `pnpm-lock.yaml` y `.eslintrc.json`.

---

## 13. Checklist de aceptación

- [x] Login/logout reales con validación en base y sesión persistida.
- [x] Hash seguro, validación de claves y errores genéricos.
- [x] Cookie HttpOnly, SameSite y Secure en producción; CSRF en mutaciones.
- [x] Throttling de login.
- [x] Identidad separada del mecanismo, preparada para AD sin simularla.
- [x] Registro central de permisos sincronizado y visible en el panel.
- [x] Permisos retirados desactivados sin perder asignaciones.
- [x] Admin con acceso total, incluidos permisos futuros; usuarios normales denegados por defecto.
- [x] Panel de usuarios: listar, buscar, crear, editar, activar/desactivar, resetear clave.
- [x] Asignación de permisos por módulo, con seleccionar todo y bloqueo de autoescalada.
- [x] Sitios autorizados separados de la selección visual.
- [x] Backend valida sitio/host/item en cada endpoint (sin IDOR).
- [x] Topología única y compartida por sitio con view/edit aplicados en todas las rutas.
- [x] Migración de datos previos preservando sitios, hosts, preferencias y topologías.
- [x] Hooks reutilizables deny-by-default e identidad desde la sesión.
- [x] Auditoría de login, logout, usuarios, permisos, accesos y topología, sin secretos.
- [x] Protección del último administrador en backend y base.
- [x] Frontend sin perfil ficticio, con navegación y acciones filtradas por permisos.
- [x] Admin inicial por variables de entorno, sin claves en el repositorio.
- [x] Pruebas de autenticación, permisos, sitios, topologías y seguridad (59 en verde).
