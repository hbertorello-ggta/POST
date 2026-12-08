-- 007: topologia compartida por sitio (antes era por usuario).
-- Se conserva la version mas reciente de cada sitio en site_topologies_legacy.

ALTER TABLE site_topologies RENAME TO site_topologies_legacy;

CREATE TABLE site_topologies (
  site_code  text PRIMARY KEY REFERENCES sites(code) ON DELETE CASCADE ON UPDATE CASCADE,
  nodes      jsonb NOT NULL DEFAULT '[]'::jsonb,
  links      jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL
);

INSERT INTO site_topologies (site_code, nodes, links, updated_at)
SELECT DISTINCT ON (t.site_code) t.site_code, t.nodes, t.links, t.updated_at
FROM site_topologies_legacy t
JOIN sites s ON s.code = t.site_code
ORDER BY t.site_code, t.updated_at DESC;
