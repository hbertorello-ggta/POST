-- Topologias 3D personalizadas por sitio y usuario (nodos, posiciones, enlaces e items asignados).
CREATE TABLE IF NOT EXISTS site_topologies (
  user_id     text NOT NULL,
  site_code   text NOT NULL CHECK (site_code ~ '^[A-Z0-9]{2,5}$'),
  nodes       jsonb NOT NULL DEFAULT '[]',
  links       jsonb NOT NULL DEFAULT '[]',
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, site_code)
);
