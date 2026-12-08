-- Rollback de 007: vuelve a la topologia por usuario.

DROP TABLE IF EXISTS site_topologies;
ALTER TABLE site_topologies_legacy RENAME TO site_topologies;
