import {
  Device,
  OperationalStatus,
  SiteId,
  TopologyLink,
  TopologyNode,
  ZabbixItemReading,
} from '../types/monitoring';
import { PILAR_TOPOLOGY_LINKS, PILAR_TOPOLOGY_NODES } from '../data/mockData';
import { LiveZabbixItemValue } from './zabbixApi';

const STORAGE_PREFIX = 'post-site-topology-v1-';

export interface SavedSiteTopology {
  nodes: TopologyNode[];
  links: TopologyLink[];
  updatedAt?: string;
}

export function loadLocalSiteTopology(siteCode: string): SavedSiteTopology | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${siteCode.toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSiteTopology;
    if (!Array.isArray(parsed?.nodes) || !Array.isArray(parsed?.links)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalSiteTopology(
  siteCode: string,
  nodes: TopologyNode[],
  links: TopologyLink[]
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: SavedSiteTopology = {
      nodes,
      links,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${siteCode.toUpperCase()}`,
      JSON.stringify(payload)
    );
  } catch {
    // ignore quota errors
  }
}

export function clearLocalSiteTopology(siteCode: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${siteCode.toUpperCase()}`);
  } catch {
    // ignore
  }
}

function inferRoleFromDevice(dev: Device): TopologyNode['role'] {
  const nameUpper = dev.name.toUpperCase();
  if (dev.type === 'firewall') return 'firewall';
  if (dev.type === 'router' || dev.type === 'link' || dev.type === 'border') return 'router';
  if (dev.type === 'cloud') return 'border';
  if (dev.type === 'switch') {
    if (nameUpper.includes('CORE') || nameUpper.includes('CR-')) return 'core';
    if (nameUpper.includes('DIST') || nameUpper.includes('AGG')) return 'distribution';
    return 'access';
  }
  if (dev.type === 'ap' || dev.type === 'access_point') return 'ap';
  if (dev.type === 'server' || dev.type === 'esxi' || dev.type === 'pserver') return 'server';
  if (dev.type === 'storage') return 'storage';
  if (dev.type === 'ups' || dev.type === 'pdu') return 'power_distribution';
  return 'other';
}

/**
 * Organiza jerÃ¡rquicamente una lista de nodos sobre coordenadas del plano (0..960 x 0..640).
 */
export function computeHierarchicalLayout(nodes: TopologyNode[]): TopologyNode[] {
  const tier0 = nodes.filter((n) => n.type === 'cloud' || n.role === 'border');
  const tier1 = nodes.filter(
    (n) => (n.role === 'firewall' || n.role === 'router') && !tier0.includes(n)
  );
  const tier2 = nodes.filter((n) => n.role === 'core');
  const tier3 = nodes.filter((n) => n.role === 'distribution');
  const assigned = new Set([...tier0, ...tier1, ...tier2, ...tier3].map((n) => n.id));
  const tier4 = nodes.filter((n) => !assigned.has(n.id));

  const placeRow = (row: TopologyNode[], y: number, spread = 820): Map<string, { x: number; y: number }> => {
    const pos = new Map<string, { x: number; y: number }>();
    if (row.length === 0) return pos;
    const center = 480;
    if (row.length === 1) {
      pos.set(row[0].id, { x: center, y });
      return pos;
    }
    const maxStep = 230;
    const step = Math.min(maxStep, spread / Math.max(1, row.length - 1));
    const totalW = step * (row.length - 1);
    const startX = center - totalW / 2;
    row.forEach((n, idx) => {
      pos.set(n.id, { x: Math.round(startX + idx * step), y });
    });
    return pos;
  };

  // Si tier4 tiene muchos equipos (>6), los acomoda en dos sub-filas para mantener claridad visual
  const tier4RowA = tier4.length > 6 ? tier4.slice(0, Math.ceil(tier4.length / 2)) : tier4;
  const tier4RowB = tier4.length > 6 ? tier4.slice(Math.ceil(tier4.length / 2)) : [];

  const allPos = new Map<string, { x: number; y: number }>([
    ...placeRow(tier0, 50, 500),
    ...placeRow(tier1, tier0.length > 0 ? 155 : 70, 540),
    ...placeRow(tier2, 280, 520),
    ...placeRow(tier3, 415, 760),
    ...placeRow(tier4RowA, tier3.length > 0 ? 550 : 440, 880),
    ...placeRow(tier4RowB, 680, 880),
  ]);

  return nodes.map((n) => {
    const p = allPos.get(n.id);
    return p ? { ...n, x: p.x, y: p.y } : n;
  });
}

/**
 * Compute ordered (hierarchical by connection) positions for nodes based on link topology.
 * - Level 0: cloud/internet nodes (top)
 * - Level N: nodes connected to level N-1
 * Positioning rules within a parent:
 *   - 1 child: centered under parent
 *   - 2 children: side by side, centered under parent
 *   - 3+ children: in a line, centered under parent
 * Custom (manually saved) x,y positions are preserved and not overwritten.
 */
export function computeOrderedLayout(
  nodes: TopologyNode[],
  links: TopologyLink[],
  savedPositions: Record<string, { x: number; y: number }> = {}
): Record<string, { x: number; y: number }> {
  // Build adjacency: parent -> children (downstream direction)
  // We consider links where the node is source as "parent" of target
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  // Identify root nodes (cloud or border role) as level 0
  const roots = nodes.filter((n) => n.type === 'cloud' || n.role === 'border');

  // BFS to assign levels
  const levelMap: Record<string, number> = {};
  const childrenMap: Record<string, string[]> = {}; // parentId -> children ids

  // Initialize all nodes at level -1 (unassigned)
  nodes.forEach((n) => (levelMap[n.id] = -1));

  // Roots are level 0
  roots.forEach((root) => {
    levelMap[root.id] = 0;
    if (!childrenMap[root.id]) childrenMap[root.id] = [];
  });

  // Build children links: for each link, if source has a lower level, target is child of source
  // We need to propagate levels BFS-style
  let changed = true;
  while (changed) {
    changed = false;
    for (const link of links) {
      const src = nodeMap.get(link.sourceNodeId);
      const tgt = nodeMap.get(link.targetNodeId);
      if (!src || !tgt) continue;

      const srcLevel = levelMap[link.sourceNodeId];
      const tgtLevel = levelMap[link.targetNodeId];

      // If source has a level and target doesn't, or target level > source level + 1, update
      if (srcLevel >= 0 && tgtLevel < 0) {
        levelMap[link.targetNodeId] = srcLevel + 1;
        changed = true;
      } else if (srcLevel >= 0 && tgtLevel >= 0 && tgtLevel < srcLevel + 1) {
        // Target already assigned but can be moved up; be conservative: only if not already at a lower level
        // We keep the minimum level assignment (first found wins in BFS order)
      }
    }
  }

  // Ensure any remaining unassigned nodes get level based on connectivity to roots
  for (const node of nodes) {
    if (levelMap[node.id] < 0) {
      // Assign level 1 as default if connected to anything, else 0
      levelMap[node.id] = 0;
    }
  }

  // Build childrenMap based on final levels
  for (const link of links) {
    const srcLevel = levelMap[link.sourceNodeId];
    const tgtLevel = levelMap[link.targetNodeId];
    if (srcLevel >= 0 && tgtLevel > srcLevel) {
      if (!childrenMap[link.sourceNodeId]) childrenMap[link.sourceNodeId] = [];
      childrenMap[link.sourceNodeId].push(link.targetNodeId);
    }
  }

  // Now compute x positions per level, per parent
  // Group nodes by level
  const maxLevel = Math.max(...Object.values(levelMap), 0);
  const levels: Record<string, string[]> = {};
  for (let lvl = 0; lvl <= maxLevel; lvl++) {
    levels[lvl] = [];
  }
  for (const node of nodes) {
    const lvl = levelMap[node.id];
    if (lvl >= 0 && lvl <= maxLevel) {
      levels[lvl].push(node.id);
    }
  }

  // Compute positions
  const positions: Record<string, { x: number; y: number }> = {};

  // First, preserve any saved custom positions
  for (const [id, pos] of Object.entries(savedPositions)) {
    // Only apply if the node exists in our data
    if (nodeMap.has(id)) {
      positions[id] = { x: pos.x, y: pos.y };
    }
  }

  // For each level, compute x positions for nodes not yet positioned
  // y is determined by level (vertical spacing)
  const verticalSpacing = 80; // px between levels
  const minY = 50; // top margin

  for (let lvl = 1; lvl <= maxLevel; lvl++) {
    const nodesAtLevel = levels[lvl] || [];
    if (nodesAtLevel.length === 0) continue;

    // Group nodes by parent at the previous level
    const parentGroups: Record<string, string[]> = {};
    for (const nodeId of nodesAtLevel) {
      const parentId = findParent(nodeId, links, levelMap, nodeMap, childrenMap, lvl - 1);
      if (parentId) {
        if (!parentGroups[parentId]) parentGroups[parentId] = [];
        parentGroups[parentId].push(nodeId);
      } else {
        // Orphan at this level - place under first available node at prev level or at center
        parentGroups['__orphan__'] = parentGroups['__orphan__'] || [];
        parentGroups['__orphan__'].push(nodeId);
      }
    }

    // Determine the y for this level
    const levelY = minY + lvl * verticalSpacing;

    // Position each group under its parent
    for (const [parentId, children] of Object.entries(parentGroups)) {
      const parentPos = positions[parentId];
      if (!parentPos) continue; // parent not positioned yet, skip

      const px = parentPos.x;
      const count = children.length;

      let childXs: number[];
      if (count === 1) {
        // Single child: centered under parent
        childXs = [px];
      } else if (count === 2) {
        // Two children: side by side, centered under parent
        const childWidth = 128; // approximate sprite width
        const totalWidth = childWidth * 2 + 40; // 2 children + gap
        childXs = [px - totalWidth / 2 + childWidth / 2, px + totalWidth / 2 - childWidth / 2];
      } else {
        // 3+ children: in a line, centered under parent
        const childWidth = 128;
        const spacing = 60; // gap between children
        const totalWidth = childWidth * count + spacing * (count - 1);
        const start = px - totalWidth / 2;
        childXs = [];
        for (let i = 0; i < count; i++) {
          childXs.push(start + i * (childWidth + spacing));
        }
      }

      // Assign x positions to children (if not already saved)
      children.forEach((childId, idx) => {
        if (!positions[childId]) {
          positions[childId] = { x: childXs[idx], y: levelY };
        }
      });
    }
  }

  // Fill any remaining un-positioned nodes at level 0 or ungrouped
  for (const node of nodes) {
    if (!positions[node.id] && levelMap[node.id] !== -1) {
      // Default: place at center of its level
      const lvl = levelMap[node.id];
      const levelY = minY + lvl * verticalSpacing;
      const centerX = 480;
      if (!positions[node.id]) {
        positions[node.id] = { x: centerX, y: levelY };
      }
    }
  }

  return positions;
}

/** Finds the parent node id at a given level for a target node. */
function findParent(
  targetId: string,
  links: TopologyLink[],
  levelMap: Record<string, number>,
  nodeMap: Map<string, TopologyNode>,
  childrenMap: Record<string, string[]>,
  targetLevel: number
): string | null {
  // Look for a parent at targetLevel whose level is targetLevel - 1 and has a link to target
  for (const link of links) {
    if (link.targetNodeId !== targetId) continue;
    const srcLevel = levelMap[link.sourceNodeId];
    if (srcLevel === targetLevel) {
      return link.sourceNodeId;
    }
  }
  // If not found via direct link, check childrenMap at previous level
  // This is a fallback: find any node at targetLevel-1 that is connected
  for (const [parentId, children] of Object.entries(childrenMap)) {
    if (children.includes(targetId)) {
      const pLevel = levelMap[parentId];
      if (pLevel === targetLevel) {
        return parentId;
      }
    }
  }
  return null;
}

/**
 * Construye una topologÃ­a inicial coherente por sitio a partir de sus equipos reales (o mock).
 */
export function buildInitialSiteTopology(
  siteId: SiteId,
  siteDevices: Device[]
): { nodes: TopologyNode[]; links: TopologyLink[] } {
  // Si es PLR usando el set mock original, conserva la topologÃ­a rica prearmada
  if (
    siteId === 'PLR' &&
    siteDevices.some((d) => d.id === 'sw-plr-core-01') &&
    siteDevices.some((d) => d.id === 'fw-plr-01')
  ) {
    return {
      nodes: PILAR_TOPOLOGY_NODES.map((n) => ({ ...n })),
      links: PILAR_TOPOLOGY_LINKS.map((l) => ({ ...l })),
    };
  }

  // Selecciona hasta 14 equipos representativos prioritarios para que el arranque 3D sea limpio y legible
  const priorityOrder = (d: Device): number => {
    if (d.type === 'firewall') return 1;
    if (d.type === 'router' || d.type === 'link') return 2;
    if (d.type === 'switch') return d.name.toUpperCase().includes('CORE') ? 3 : 4;
    if (d.type === 'esxi' || d.type === 'server') return 5;
    if (d.type === 'ap' || d.type === 'access_point') return 6;
    if (d.type === 'printer') return 7;
    if (d.type === 'ups') return 8;
    return 9;
  };

  const sortedDevices = [...siteDevices].sort((a, b) => priorityOrder(a) - priorityOrder(b));
  const selectedDevices = sortedDevices.slice(0, 14);

  const rawNodes: TopologyNode[] = selectedDevices.map((d) => ({
    id: `node-${d.id}`,
    deviceId: d.id,
    siteId,
    label: d.name,
    sublabel: d.model || d.type.toUpperCase(),
    modelName: d.model,
    type: d.type,
    role: inferRoleFromDevice(d),
    x: 480,
    y: 300,
    status: d.status,
    ip: d.ip || 'Sin IP',
    portsTotal: d.telemetry.portsTotal ?? d.telemetry.totalPorts,
    portsActive: d.telemetry.portsActive ?? d.telemetry.activePortsCount,
    cpuUsagePercent: d.telemetry.cpuUsagePercent,
    vmCount: d.telemetry.vmCount,
    clientsConnected: d.telemetry.clientsConnected,
    bandwidthMbps: d.telemetry.bandwidthMbps,
  }));

  // Si hay dispositivos en el sitio pero ningÃºn nodo border/cloud, agrega un nodo lÃ³gico Internet de cabecera
  if (rawNodes.length > 0 && !rawNodes.some((n) => n.type === 'cloud' || n.role === 'border')) {
    rawNodes.unshift({
      id: `node-internet-${siteId}`,
      siteId,
      label: 'Internet / WAN',
      sublabel: 'Enlace Externo',
      type: 'cloud',
      role: 'border',
      x: 480,
      y: 50,
      status: 'normal',
      ip: 'WAN',
    });
  }

  const nodes = computeHierarchicalLayout(rawNodes);
  const links: TopologyLink[] = [];

  const internet = nodes.find((n) => n.type === 'cloud' || n.role === 'border');
  const fwOrRouter = nodes.filter((n) => n.role === 'firewall' || n.role === 'router');
  const cores = nodes.filter((n) => n.role === 'core');
  const dists = nodes.filter((n) => n.role === 'distribution');
  const accesses = nodes.filter((n) => n.role === 'access');
  const endpoints = nodes.filter(
    (n) =>
      n.id !== internet?.id &&
      !fwOrRouter.includes(n) &&
      !cores.includes(n) &&
      !dists.includes(n) &&
      !accesses.includes(n)
  );

  const hubRoot = cores[0] ?? dists[0] ?? fwOrRouter[0] ?? accesses[0];

  const pushLink = (src: TopologyNode, tgt: TopologyNode, speed = '1 Gbps') => {
    if (!src || !tgt || src.id === tgt.id) return;
    links.push({
      id: `link-${src.id}-${tgt.id}`,
      siteId,
      sourceNodeId: src.id,
      sourcePort: 'Uplink',
      targetNodeId: tgt.id,
      targetPort: 'Downlink',
      speed,
      status:
        src.status === 'critical' || tgt.status === 'critical'
          ? 'critical'
          : src.status === 'warning' || tgt.status === 'warning'
          ? 'warning'
          : 'normal',
      trafficRxMbps: 0,
      trafficTxMbps: 0,
      errors: 0,
      vlan: 'Auto-jerarquÃ­a',
      isManual: false,
      discoveryProtocol: 'LLDP',
    });
  };

  if (internet && fwOrRouter.length > 0) {
    fwOrRouter.forEach((n) => pushLink(internet, n, '1 Gbps'));
  } else if (internet && hubRoot) {
    pushLink(internet, hubRoot, '1 Gbps');
  }

  if (cores.length > 0) {
    fwOrRouter.forEach((fw) => pushLink(fw, cores[0], '10 Gbps'));
    cores.slice(1).forEach((c) => pushLink(cores[0], c, '10 Gbps'));
  }

  const distParent = cores[0] ?? fwOrRouter[0] ?? internet;
  dists.forEach((d) => {
    if (distParent) pushLink(distParent, d, '10 Gbps');
  });

  const accParents = dists.length > 0 ? dists : cores.length > 0 ? cores : fwOrRouter;
  accesses.forEach((a, idx) => {
    const parent = accParents[idx % Math.max(1, accParents.length)] ?? hubRoot;
    if (parent) pushLink(parent, a, '1 Gbps');
  });

  const leafParents = accesses.length > 0 ? accesses : dists.length > 0 ? dists : cores.length > 0 ? cores : fwOrRouter;
  endpoints.forEach((ep, idx) => {
    const parent =
      ep.role === 'server' && cores[0]
        ? cores[0]
        : leafParents[idx % Math.max(1, leafParents.length)] ?? hubRoot;
    if (parent) pushLink(parent, ep, ep.role === 'server' ? '10 Gbps' : '1 Gbps');
  });

  return { nodes, links };
}

/**
 * Sincroniza el estado operativo vivo (status, IP, modelo) de los nodos ligados a hosts reales.
 */
export function mergeLiveDeviceStatusIntoNodes(
  nodes: TopologyNode[],
  siteDevices: Device[]
): TopologyNode[] {
  const byId = new Map(siteDevices.map((d) => [d.id, d]));
  let changed = false;
  const withDeviceStatus = nodes.map((node) => {
    if (!node.deviceId) return node;
    const dev = byId.get(node.deviceId);
    if (!dev) return node;
    const merged: TopologyNode = {
      ...node,
      status: dev.status,
      ip: dev.ip || node.ip,
      modelName: dev.model || node.modelName,
      portsTotal: dev.telemetry.portsTotal ?? dev.telemetry.totalPorts ?? node.portsTotal,
      portsActive: dev.telemetry.portsActive ?? dev.telemetry.activePortsCount ?? node.portsActive,
      cpuUsagePercent: dev.telemetry.cpuUsagePercent ?? node.cpuUsagePercent,
      vmCount: dev.telemetry.vmCount ?? node.vmCount,
      clientsConnected: dev.telemetry.clientsConnected ?? node.clientsConnected,
      uptimeText:
        dev.telemetry.uptimeDays !== undefined
          ? `${dev.telemetry.uptimeDays}d`
          : node.uptimeText,
    };
    // Mantiene la referencia si nada cambió: evita re-renders en cada polling.
    if (
      merged.status === node.status &&
      merged.ip === node.ip &&
      merged.modelName === node.modelName &&
      merged.portsTotal === node.portsTotal &&
      merged.portsActive === node.portsActive &&
      merged.cpuUsagePercent === node.cpuUsagePercent &&
      merged.vmCount === node.vmCount &&
      merged.clientsConnected === node.clientsConnected &&
      merged.uptimeText === node.uptimeText
    ) {
      return node;
    }
    changed = true;
    return merged;
  });

  const childrenByRack = new Map<string, TopologyNode[]>();
  for (const node of withDeviceStatus) {
    if (!node.parentRackId) continue;
    const list = childrenByRack.get(node.parentRackId) ?? [];
    list.push(node);
    childrenByRack.set(node.parentRackId, list);
  }

  const finalNodes = withDeviceStatus.map((node) => {
    if (node.kind !== 'rack' && node.type !== 'rack') return node;
    const children = childrenByRack.get(node.id) ?? [];
    let aggregated: OperationalStatus = 'normal';
    if (children.some((c) => c.status === 'critical')) {
      aggregated = 'critical';
    } else if (
      children.some(
        (c) =>
          c.status === 'warning' ||
          c.status === 'degraded' ||
          c.status === 'high' ||
          c.status === 'medium'
      )
    ) {
      aggregated = 'warning';
    } else if (children.length === 0) {
      aggregated = node.status;
    }
    if (aggregated === node.status) return node;
    changed = true;
    return { ...node, status: aggregated };
  });

  return changed ? finalNodes : nodes;
}

export function formatZabbixReadingValue(
  rawValue: string | number | undefined,
  units = ''
): { formatted: string; numeric: number | null; isError: boolean } {
  if (rawValue === undefined || rawValue === null) {
    return { formatted: 'Sin lectura', numeric: null, isError: true };
  }
  const str = String(rawValue).trim();
  if (str === '' || /^(error|unsupported|timeout|n\/a|nan)$/i.test(str)) {
    return { formatted: str || 'Error', numeric: null, isError: true };
  }

  const num = Number(str);
  if (!Number.isFinite(num)) {
    return { formatted: `${str}${units ? ` ${units}` : ''}`, numeric: null, isError: false };
  }

  const unitLower = units.trim().toLowerCase();

  // Escala automÃ¡tica para bits/s o bytes/s (trÃ¡fico de red Zabbix)
  if (unitLower === 'bps' || unitLower === 'bit/s') {
    if (num >= 1_000_000_000) return { formatted: `${(num / 1_000_000_000).toFixed(2)} Gbps`, numeric: num, isError: false };
    if (num >= 1_000_000) return { formatted: `${(num / 1_000_000).toFixed(1)} Mbps`, numeric: num, isError: false };
    if (num >= 1_000) return { formatted: `${(num / 1_000).toFixed(1)} Kbps`, numeric: num, isError: false };
    return { formatted: `${Math.round(num)} bps`, numeric: num, isError: false };
  }
  if (unitLower === 'bps_mbps' || unitLower === 'mbps') {
    if (num >= 1_000) return { formatted: `${(num / 1_000).toFixed(2)} Gbps`, numeric: num, isError: false };
    return { formatted: `${num.toFixed(num >= 10 ? 1 : 2)} Mbps`, numeric: num, isError: false };
  }
  if (unitLower === 'b/s' || unitLower === 'bytes/s' || unitLower === 'bps_bytes') {
    const bits = num * 8;
    if (bits >= 1_000_000_000) return { formatted: `${(bits / 1_000_000_000).toFixed(2)} Gbps`, numeric: num, isError: false };
    if (bits >= 1_000_000) return { formatted: `${(bits / 1_000_000).toFixed(1)} Mbps`, numeric: num, isError: false };
    if (bits >= 1_000) return { formatted: `${(bits / 1_000).toFixed(1)} Kbps`, numeric: num, isError: false };
    return { formatted: `${Math.round(bits)} bps`, numeric: num, isError: false };
  }
  if (unitLower === 'uptime' || (unitLower === 's' && num >= 3600)) {
    const d = Math.floor(num / 86400);
    const h = Math.floor((num % 86400) / 3600);
    const m = Math.floor((num % 3600) / 60);
    const fmt = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
    return { formatted: fmt, numeric: num, isError: false };
  }

  const rounded = Number.isInteger(num) ? String(num) : num.toFixed(2);
  return {
    formatted: `${rounded}${units ? ` ${units}` : ''}`,
    numeric: num,
    isError: false,
  };
}

export type LinkVisualState = 'active' | 'idle' | 'error';

export interface LinkLiveEvaluation {
  visualState: LinkVisualState;
  displayValue: string;
  numericValue: number | null;
  bpsEquivalent: number;
  itemName: string | null;
  errorReason?: string;
}

/**
 * Regla exacta pedida por el usuario para lÃ­neas de conexiÃ³n:
 * - Si el dato asignado da error (o el enlace estÃ¡ crÃ­tico/error) => rojo ('error')
 * - Si tiene un dato asignado con valor numÃ©rico > 0 => animaciÃ³n de luz viajando ('active')
 * - Si el dato asignado estÃ¡ en 0 (o sin dato en estado normal) => estÃ¡tico como la imagen ('idle')
 */
export function evaluateLinkLiveState(
  link: TopologyLink,
  liveItemsMap: Record<string, LiveZabbixItemValue | ZabbixItemReading>,
  sourceStatus?: OperationalStatus,
  targetStatus?: OperationalStatus
): LinkLiveEvaluation {
  const binding = link.metricBinding;

  if (binding) {
    const reading = liveItemsMap[binding.itemid] as LiveZabbixItemValue | undefined;

    if (!reading) {
      // Mientras no cargÃ³ o no existe el item en Zabbix: si el enlace marca error, rojo; si no, verificar fallback
      if (link.status === 'critical') {
        return {
          visualState: 'error',
          displayValue: 'Error / Enlace caÃ­do',
          numericValue: null,
          bpsEquivalent: 0,
          itemName: binding.name,
          errorReason: 'Enlace en estado crÃ­tico',
        };
      }
      return {
        visualState: 'error',
        displayValue: 'Error sin lectura',
        numericValue: null,
        bpsEquivalent: 0,
        itemName: binding.name,
        errorReason: 'El Ã­tem asignado no devolviÃ³ lectura',
      };
    }

    if (reading.state === 1 || (reading.error && reading.error.trim() !== '')) {
      return {
        visualState: 'error',
        displayValue: reading.error || 'Error en Ã­tem Zabbix',
        numericValue: null,
        bpsEquivalent: 0,
        itemName: binding.name,
        errorReason: reading.error || 'Ãtem no soportado o con error',
      };
    }

    const parsed = formatZabbixReadingValue(reading.value, reading.units || binding.units || '');
    if (parsed.isError || parsed.numeric === null) {
      return {
        visualState: 'error',
        displayValue: parsed.formatted,
        numericValue: null,
        bpsEquivalent: 0,
        itemName: binding.name,
        errorReason: 'Valor no numÃ©rico o con error',
      };
    }

    const unitLower = (reading.units || binding.units || '').toLowerCase();
    const bpsEquivalent =
      unitLower.includes('gbps')
        ? parsed.numeric * 1_000_000_000
        : unitLower.includes('mbps')
        ? parsed.numeric * 1_000_000
        : unitLower.includes('kbps')
        ? parsed.numeric * 1_000
        : unitLower === 'b/s' || unitLower === 'bytes/s'
        ? parsed.numeric * 8
        : parsed.numeric;

    if (parsed.numeric > 0) {
      return {
        visualState: 'active',
        displayValue: parsed.formatted,
        numericValue: parsed.numeric,
        bpsEquivalent,
        itemName: binding.name,
      };
    }

    return {
      visualState: 'idle',
      displayValue: parsed.formatted,
      numericValue: 0,
      bpsEquivalent: 0,
      itemName: binding.name,
    };
  }

  // Sin Ã­tem asignado manualmente: respeta estado de error crÃ­tico si existe; si no, estÃ¡tico como la imagen
  if (link.status === 'critical' || sourceStatus === 'critical' || targetStatus === 'critical') {
    return {
      visualState: 'error',
      displayValue: 'Error / Sin conectividad',
      numericValue: null,
      bpsEquivalent: 0,
      itemName: null,
      errorReason: 'Estado crÃ­tico detectado',
    };
  }

  const fallbackMbps = (link.trafficRxMbps || 0) + (link.trafficTxMbps || 0);
  if (fallbackMbps > 0) {
    return {
      visualState: 'active',
      displayValue:
        fallbackMbps >= 1000
          ? `${(fallbackMbps / 1000).toFixed(2)} Gbps`
          : `${fallbackMbps.toFixed(0)} Mbps`,
      numericValue: fallbackMbps,
      bpsEquivalent: fallbackMbps * 1_000_000,
      itemName: 'TrÃ¡fico estimado del enlace',
    };
  }

  return {
    visualState: 'idle',
    displayValue: '0 bps (Sin Ã­tem asignado)',
    numericValue: 0,
    bpsEquivalent: 0,
    itemName: null,
  };
}
