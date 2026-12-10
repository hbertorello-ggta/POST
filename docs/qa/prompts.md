# Prompts completos para codemode-agents

## Chat 1: Cimientos
TAREAS:
1. Añadir router React con rutas: /sites/:id, /devices/:id, /sites/:id/topology, /config/:tab. Sincronizar con viewMode.
2. Crear componente Dialog.tsx compartido con: role='dialog', aria-modal, ESC para cerrar, atrapa foco.
3. Extraer routing a src/lib/route.ts.
4. Fix data-expanded inverted en GlassSidebar.tsx.
5. Fix posición FloatingWindowManager sobre contenido, no barra.
6. Añadir nombre accesible a enlaces del menú compacto.

VERIFICACIÓN: pnpm build && pnpm test && localhost:3000

## Chat 2: Verdad de datos
TAREAS:
1. A-06: disponibilidad = hosts operativos / totales, ponderado.
2. A-07: separar 'Sitios monitoreados' vs 'Sitios operativos (0/N)'.
3. A-08: regla crítico si disponibilidad < 80%.
4. A-11: KPIs topología derivan de los mismos datos que Overview.
5. A-12: ping caído = '—' con color rojo.
6. E-09: unificar '--', '0,00%', 'Sin datos' → '--' solo.

## Chat 3: Listas y búsqueda
TAREAS:
1. B-01: puertos sin paréntesis vacíos.
2. B-02: hostname como título, IP en span monoespacado.
3. B-03: búsqueda exacto primero, sin silencio.
4. B-04: buscador + agrupación métricas.
5. B-05: deduplicar eventos Veeam job vs session.
6. B-08: auditoría legible con traducción.
