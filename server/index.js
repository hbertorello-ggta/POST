import { config } from './config.js';
import { pool } from './db.js';
import { migrate } from './migrate.js';
import { createZabbixClient } from './zabbix.js';
import { buildApp } from './app.js';
import { syncPermissions } from './permissions.js';
import { adoptLegacyData, ensureInitialAdmin } from './bootstrap.js';
import { pruneExpiredSessions } from './auth.js';

const zabbix = createZabbixClient(config.zabbix);
const app = buildApp({ pool, zabbix, config });
const log = (msg) => app.log.info(msg);

const start = async () => {
  try {
    if (config.databaseUrl) {
      await migrate(pool, log);
      await syncPermissions(pool, log);
      const pruned = await pruneExpiredSessions(pool);
      if (pruned) log('sesiones expiradas eliminadas: ' + pruned);
      const stale = await pool.query("UPDATE chat_messages SET status = 'interrupted' WHERE status = 'pending'");
      if (stale.rowCount) log('turnos de chat interrumpidos por reinicio: ' + stale.rowCount);
      const admin = await ensureInitialAdmin(pool, config.initialAdmin, log);
      if (admin) await adoptLegacyData(pool, admin.id, log);
      setInterval(() => {
        pruneExpiredSessions(pool).catch((err) => app.log.warn({ err }, 'No se pudieron purgar sesiones expiradas'));
      }, 60 * 60 * 1000).unref();
    } else {
      app.log.warn('DATABASE_URL no definido: autenticacion, permisos y persistencia no funcionaran');
    }
    await app.listen({ port: config.port, host: config.host });
  } catch (e) {
    app.log.error(e);
    process.exit(1);
  }
};

start();
