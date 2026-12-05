import { TopologyLink, TopologyNode } from '../types/monitoring';

/**
 * ============================================================================
 * FASE 2 — LAYOUT JERÁRQUICO TOP-DOWN (CERO SUPERPOSICIÓN)
 * ============================================================================
 * Sistema de coordenadas lógicas (x, y) del plano 2D base, ANTES de la
 * proyección CSS isométrica. Los cables SVG se recalculan solos al actualizar
 * las coordenadas de los nodos en el estado.
 *
 * Estrategia en 4 pasos:
 *   1. Niveles (BFS con regla DAG: nivel = max(padres) + 1)
 *   2. Árbol de cálculo: cada nodo elige UN ÚNICO padre principal (el más
 *      profundo) para no duplicarse ni romper los anchos.
 *   3. Post-Order (abajo → arriba): subtreeWidth de cada nodo.
 *   4. Pre-Order (arriba → abajo): x = centro exacto de su bloque.
 * ============================================================================
 */

/** Ancho lógico del nodo (px). */
export const NODE_WIDTH = 140;
/** Separación horizontal mínima entre ramas / hermanos (px). */
export const X_GAP = 160;
/** Separación vertical entre niveles de profundidad (px). */
export const Y_SPACING = 220;
/** Origen del plano en el eje X (centro lógico del mundo 960px). */
export const BASE_X = 480;
/** Origen del plano en el eje Y (margen superior). */
export const BASE_Y = 60;

export interface LayoutPosition {
  x: number;
  y: number;
}

/**
 * Calcula las posiciones (x, y) lógicas de todos los nodos siguiendo la
 * topología de conexiones. Devuelve un mapa id -> posición; los nodos que no
 * aparezcan en el mapa conservan su posición actual.
 */
export function computeTopDownLayout(
  nodes: TopologyNode[],
  links: TopologyLink[]
): Record<string, LayoutPosition> {
  if (nodes.length === 0) return {};

  const validLinks = links.filter(
    (l) =>
      l.sourceNodeId !== l.targetNodeId &&
      nodes.some((n) => n.id === l.sourceNodeId) &&
      nodes.some((n) => n.id === l.targetNodeId)
  );

  // ------------------------------------------------------------------
  // PASO 1 — NIVELES (eje Y lógico / profundidad)
  // ------------------------------------------------------------------

  // Raíces: nodos Nube (ISP / Internet). Si no hay, los que no reciben
  // conexiones entrantes. Si tampoco hay, el primero de la lista.
  let roots = nodes.filter((n) => n.type === 'cloud' || n.role === 'border');
  if (roots.length === 0) {
    const hasIncoming = new Set(validLinks.map((l) => l.targetNodeId));
    roots = nodes.filter((n) => !hasIncoming.has(n.id));
    if (roots.length === 0) roots = [nodes[0]];
  }
  const rootIds = new Set(roots.map((r) => r.id));

  // Nivel inicial: raíces = 0.
  const level = new Map<string, number>();
  roots.forEach((r) => level.set(r.id, 0));

  // BFS con regla anti-duplicados para DAG (múltiples padres):
  // nivel(hijo) = max(niveles de TODOS sus padres) + 1 → el hijo queda
  // inmediatamente debajo de su padre MÁS PROFUNDO y nunca se duplica.
  let changed = true;
  while (changed) {
    changed = false;
    for (const link of validLinks) {
      const parentLevel = level.get(link.sourceNodeId);
      if (parentLevel === undefined) continue;
      const childLevel = level.get(link.targetNodeId);
      const candidate = parentLevel + 1;
      if (childLevel === undefined || childLevel < candidate) {
        level.set(link.targetNodeId, candidate);
        changed = true;
      }
    }
  }

  // Padre principal de cada nodo (para el árbol de anchos): entre todos los
  // padres entrantes, el MÁS PROFUNDO (empate → el primero). Así cada nodo
  // pertenece a un único bloque y el cálculo de ancho no se rompe.
  const primaryParent = new Map<string, string>();
  const incomingByChild = new Map<string, string[]>();
  for (const link of validLinks) {
    const list = incomingByChild.get(link.targetNodeId) ?? [];
    list.push(link.sourceNodeId);
    incomingByChild.set(link.targetNodeId, list);
  }
  for (const [childId, parents] of incomingByChild) {
    if (rootIds.has(childId)) continue; // las raíces no tienen padre principal
    let best = parents[0];
    for (const p of parents) {
      if ((level.get(p) ?? -1) > (level.get(best) ?? -1)) best = p;
    }
    primaryParent.set(childId, best);
  }

  // Hijos por padre principal (orden estable, excluye raíces como hijos).
  const childrenOf = new Map<string, string[]>();
  for (const [childId, parentId] of primaryParent) {
    const list = childrenOf.get(parentId) ?? [];
    if (!list.includes(childId)) list.push(childId);
    childrenOf.set(parentId, list);
  }

  // ------------------------------------------------------------------
  // PASO 2 — POST-ORDER: subtreeWidth (abajo → arriba). CERO ENCIME.
  //   hoja  → NODE_WIDTH
  //   padre → Σ(hijos.subtreeWidth) + (hijos − 1) × X_GAP
  // ------------------------------------------------------------------
  const subtreeWidth = new Map<string, number>();
  const computing = new Set<string>(); // protección contra ciclos

  const measure = (id: string): number => {
    const cached = subtreeWidth.get(id);
    if (cached !== undefined) return cached;
    if (computing.has(id)) return NODE_WIDTH; // ciclo → tratar como hoja
    computing.add(id);

    const kids = childrenOf.get(id) ?? [];
    let width: number;
    if (kids.length === 0) {
      width = NODE_WIDTH;
    } else {
      let sum = 0;
      for (const kid of kids) sum += measure(kid);
      width = sum + (kids.length - 1) * X_GAP;
    }
    computing.delete(id);
    subtreeWidth.set(id, width);
    return width;
  };

  // Medir desde las raíces cubre todo el árbol primario.
  roots.forEach((r) => measure(r.id));
  // Nodos fuera del árbol (huérfanos sueltos) también necesitan ancho.
  nodes.forEach((n) => {
    if (!subtreeWidth.has(n.id)) subtreeWidth.set(n.id, NODE_WIDTH);
  });

  // ------------------------------------------------------------------
  // PASO 3 — PRE-ORDER: coordenada X (arriba → abajo), centrado exacto.
  //   padre.x = centro de su bloque.
  //   hijo.x  = centro de su propio sub-bloque dentro del bloque del padre.
  // ------------------------------------------------------------------
  const pos: Record<string, LayoutPosition> = {};

  // Nivel 0: varias nubes se reparten horizontalmente (subtreeWidth + X_GAP),
  // con el conjunto centrado respecto a BASE_X.
  const rootsWidth =
    roots.reduce((acc, r) => acc + (subtreeWidth.get(r.id) ?? NODE_WIDTH), 0) +
    (roots.length - 1) * X_GAP;
  let cursor = BASE_X - rootsWidth / 2;
  for (const root of roots) {
    const w = subtreeWidth.get(root.id) ?? NODE_WIDTH;
    pos[root.id] = { x: Math.round(cursor + w / 2), y: BASE_Y };
    cursor += w + X_GAP;
  }

  // Descendientes: bloque del padre empieza en padre.x − padre.sw / 2.
  const placeChildren = (parentId: string, parentX: number) => {
    const kids = childrenOf.get(parentId) ?? [];
    if (kids.length === 0) return;
    const parentW = subtreeWidth.get(parentId) ?? NODE_WIDTH;
    const childY = BASE_Y + (level.get(parentId)! + 1) * Y_SPACING;
    let blockLeft = parentX - parentW / 2;
    for (const kid of kids) {
      const kidW = subtreeWidth.get(kid) ?? NODE_WIDTH;
      // Centro del hijo = mitad de su propio bloque → 1 hijo: x === padre.x ✓
      pos[kid] = { x: Math.round(blockLeft + kidW / 2), y: childY };
      placeChildren(kid, blockLeft + kidW / 2);
      blockLeft += kidW + X_GAP;
    }
  };
  for (const root of roots) {
    if (pos[root.id]) placeChildren(root.id, pos[root.id].x);
  }

  // ------------------------------------------------------------------
  // PASO 4 — HUÉRFANOS / DESCONECTADOS (sin ninguna conexión y no Nube)
  //   Fila ordenada debajo del último nivel ocupado; nunca en (0, 0).
  // ------------------------------------------------------------------
  let maxUsedLevel = 0;
  for (const p of Object.values(pos)) {
    maxUsedLevel = Math.max(maxUsedLevel, Math.round((p.y - BASE_Y) / Y_SPACING));
  }
  const orphans = nodes.filter(
    (n) =>
      !pos[n.id] &&
      !rootIds.has(n.id) &&
      !(incomingByChild.has(n.id) || validLinks.some((l) => l.sourceNodeId === n.id))
  );
  if (orphans.length > 0) {
    const orphanY = BASE_Y + (maxUsedLevel + 1) * Y_SPACING;
    const rowWidth =
      orphans.length * NODE_WIDTH + (orphans.length - 1) * X_GAP;
    let ox = BASE_X - rowWidth / 2;
    for (const orphan of orphans) {
      pos[orphan.id] = { x: Math.round(ox + NODE_WIDTH / 2), y: orphanY };
      ox += NODE_WIDTH + X_GAP;
    }
  }

  // Red de seguridad: cualquier nodo aún sin posición (componentes desconectados
  // que sí tienen enlaces) va al último nivel + 1, centrado.
  const fallbackY = BASE_Y + (maxUsedLevel + 1) * Y_SPACING;
  let fallbackIndex = 0;
  for (const node of nodes) {
    if (!pos[node.id]) {
      pos[node.id] = {
        x: Math.round(BASE_X - (fallbackIndex % 5) * (NODE_WIDTH + X_GAP) + NODE_WIDTH / 2),
        y: fallbackY,
      };
      fallbackIndex += 1;
    }
  }

  return pos;
}
