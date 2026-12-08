/**
 * Registro central y explicito de permisos.
 *
 * Esta es la unica fuente de verdad: los endpoints validan estos codigos y el
 * panel de administracion los muestra agrupados por modulo/seccion. Nunca se
 * infieren permisos desde rutas o menus.
 *
 * module / section / action: metadatos de presentacion y filtrado.
 * Agregar un permiso aqui lo hace aparecer automaticamente en la UI al
 * sincronizar (syncPermissions).
 */
export const PERMISSIONS = [
  {
    code: 'monitoring.dashboard.view',
    label: 'Ver dashboard operativo',
    description: 'Consulta el estado consolidado de sitios, dispositivos e incidentes.',
    module: 'Monitoreo',
    section: 'Dashboard',
    action: 'view',
  },
  {
    code: 'monitoring.sites.view',
    label: 'Ver catalogo de sitios',
    description: 'Lista los sitios disponibles y sus datos basicos.',
    module: 'Monitoreo',
    section: 'Sitios',
    action: 'view',
  },
  {
    code: 'monitoring.sites.select',
    label: 'Elegir sitios a monitorear',
    description: 'Permite recortar la vista a un subconjunto de los sitios autorizados.',
    module: 'Monitoreo',
    section: 'Sitios',
    action: 'select',
  },
  {
    code: 'monitoring.hosts.view',
    label: 'Ver hosts y categorias',
    description: 'Consulta hosts de Zabbix, etiquetas y categorias por sitio.',
    module: 'Monitoreo',
    section: 'Hosts',
    action: 'view',
  },
  {
    code: 'monitoring.hosts.configure',
    label: 'Ajustar hosts',
    description: 'Renombra hosts, fija categoria manual y criticidad.',
    module: 'Monitoreo',
    section: 'Hosts',
    action: 'edit',
  },
  {
    code: 'monitoring.scope.configure',
    label: 'Configurar alcance de monitoreo',
    description: 'Guarda la seleccion de sitios, hosts e items a monitorear.',
    module: 'Monitoreo',
    section: 'Alcance',
    action: 'edit',
  },
  {
    code: 'monitoring.telemetry.view',
    label: 'Ver telemetria e historico',
    description: 'Consulta lecturas en vivo, historicos y valores de items.',
    module: 'Monitoreo',
    section: 'Telemetria',
    action: 'view',
  },
  {
    code: 'topology.view',
    label: 'Ver topologia del sitio',
    description: 'Abre la topologia 3D compartida de un sitio autorizado.',
    module: 'Topologia',
    section: 'Topologia',
    action: 'view',
  },
  {
    code: 'topology.edit',
    label: 'Editar topologia del sitio',
    description: 'Crea, mueve, enlaza y elimina nodos de la topologia compartida.',
    module: 'Topologia',
    section: 'Topologia',
    action: 'edit',
  },
  {
    code: 'catalog.sites.manage',
    label: 'Administrar sitios',
    description: 'Crea, edita y elimina sitios del catalogo.',
    module: 'Catalogo',
    section: 'Sitios',
    action: 'manage',
  },
  {
    code: 'catalog.categories.manage',
    label: 'Administrar categorias',
    description: 'Crea, edita y elimina categorias y reglas de clasificacion.',
    module: 'Catalogo',
    section: 'Categorias',
    action: 'manage',
  },
  {
    code: 'settings.view',
    label: 'Acceder a configuracion',
    description: 'Abre el modulo de configuracion de la aplicacion.',
    module: 'Configuracion',
    section: 'General',
    action: 'view',
  },
  {
    code: 'settings.integrations.view',
    label: 'Ver integraciones',
    description: 'Consulta el estado de Zabbix y PostgreSQL.',
    module: 'Configuracion',
    section: 'Integraciones',
    action: 'view',
  },
  {
    code: 'users.view',
    label: 'Ver usuarios',
    description: 'Lista usuarios, roles y accesos a sitios.',
    module: 'Administracion',
    section: 'Usuarios',
    action: 'view',
  },
  {
    code: 'users.manage',
    label: 'Administrar usuarios',
    description: 'Crea, edita, activa, desactiva y resetea claves de usuarios.',
    module: 'Administracion',
    section: 'Usuarios',
    action: 'manage',
  },
  {
    code: 'permissions.manage',
    label: 'Administrar permisos',
    description: 'Asigna o quita permisos individuales y accesos a sitios.',
    module: 'Administracion',
    section: 'Permisos',
    action: 'manage',
  },
  {
    code: 'audit.view',
    label: 'Ver auditoria',
    description: 'Consulta el registro de operaciones sensibles.',
    module: 'Administracion',
    section: 'Auditoria',
    action: 'view',
  },
  {
    code: 'assistant.use',
    label: 'Usar el asistente',
    description: 'Conversa con el asistente integrado, que puede ejecutar comandos en el servidor.',
    module: 'Asistente',
    section: 'Chat',
    action: 'use',
  },
];

export const PERMISSION_CODES = PERMISSIONS.map((p) => p.code);
const PERMISSION_CODE_SET = new Set(PERMISSION_CODES);

export const isKnownPermission = (code) => PERMISSION_CODE_SET.has(code);

const UPSERT_PERMISSION =
  'INSERT INTO permissions (code, label, description, module, section, action, is_active) ' +
  'VALUES ($1, $2, $3, $4, $5, $6, true) ' +
  'ON CONFLICT (code) DO UPDATE SET ' +
  'label = EXCLUDED.label, description = EXCLUDED.description, module = EXCLUDED.module, ' +
  'section = EXCLUDED.section, action = EXCLUDED.action, is_active = true, updated_at = now()';

/**
 * Sincroniza el registro con PostgreSQL.
 * - Alta/actualizacion de metadatos.
 * - Los permisos que ya no estan en el registro quedan is_active=false
 *   (nunca se borran: se preservan asignaciones e historial de auditoria).
 * - Un permiso que reaparece se reactiva.
 */
export async function syncPermissions(pool, log = () => {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const p of PERMISSIONS) {
      await client.query(UPSERT_PERMISSION, [p.code, p.label, p.description, p.module, p.section, p.action]);
    }
    const { rows } = await client.query(
      'UPDATE permissions SET is_active = false, updated_at = now() ' +
        'WHERE is_active AND code <> ALL($1::text[]) RETURNING code',
      [PERMISSION_CODES]
    );
    await client.query('COMMIT');
    if (rows.length) log('permisos desactivados (ya no estan en el registro): ' + rows.map((r) => r.code).join(', '));
    log('registro de permisos sincronizado: ' + PERMISSIONS.length + ' permisos');
    return { registered: PERMISSIONS.length, deactivated: rows.map((r) => r.code) };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
