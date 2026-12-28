import { TopologyNode } from '../types/monitoring';
import { LiveZabbixItemValue } from './zabbixApi';

export type NodeHealthTone = 'ok' | 'warn' | 'crit' | 'neutral';

export interface NodeHealth {
  tone: NodeHealthTone;
  hasItems: boolean;
  /** true cuando todavía no llegó ninguna lectura para los ítems del nodo. */
  pending: boolean;
  pingState: 'ok' | 'fail' | 'none';
  failingItems: string[];
}

const NEUTRAL: NodeHealth = {
  tone: 'neutral',
  hasItems: false,
  pending: false,
  pingState: 'none',
  failingItems: [],
};

/**
 * Detecta si un ítem es el ping del host.
 * Cubre claves típicas de Zabbix (icmpping, icmppingsec, agent.ping)
 * y nombres con ICMP / ping.
 */
export function isPingItem(item: { key?: string; name?: string }): boolean {
  const key = String(item.key ?? '').toLowerCase();
  const name = String(item.name ?? '').toLowerCase();
  return (
    key.startsWith('icmpping') ||
    key === 'agent.ping' ||
    key.startsWith('agent.ping') ||
    key.includes('icmp') ||
    name.includes('icmp') ||
    name.includes('ping')
  );
}

function hasReading(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  return String(value).trim() !== '';
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value ?? '').trim().replace(',', '.');
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Semántica de los ítems de ping de Zabbix:
 * - icmpping / agent.ping: 0 = falla, 1 = responde.
 * - icmppingsec: <= 0 = sin respuesta.
 * Sin esto un host caído (icmpping = 0) quedaba marcado como OK.
 */
function getPingKind(item: { key?: string; name?: string } | undefined): 'status' | 'seconds' | null {
  if (!item) return null;
  const key = String(item.key ?? '')
    .toLowerCase()
    .split('[')[0]
    .trim();
  if (key === 'icmpping' || key === 'agent.ping') return 'status';
  if (key === 'icmppingsec') return 'seconds';

  const name = String(item.name ?? '').toLowerCase();
  if (!name) return null;
  if (name.includes('icmp') && name.includes('sec')) return 'seconds';
  if (name.includes('icmp') && name.includes('ping')) return 'status';
  return null;
}

/**
 * Un ítem se considera en falla cuando:
 * - Zabbix lo marca como no soportado / error (state === 1)
 * - trae un mensaje de error
 * - no devolvió ningún valor (sin datos)
 * - es un ítem de ping con valor 0 (host sin respuesta)
 */
export function isItemFailing(
  reading: LiveZabbixItemValue | undefined,
  item?: { key?: string; name?: string }
): boolean {
  if (!reading) return true;
  if (reading.state === 1) return true;
  if (reading.error && reading.error.trim().length > 0) return true;
  if (!hasReading(reading.value)) return true;

  const pingKind = getPingKind(item);
  if (pingKind) {
    const value = toNumber(reading.value);
    if (value === null) return true;
    if (pingKind === 'status') return value === 0;
    if (pingKind === 'seconds') return value <= 0;
  }

  return false;
}

/**
 * Regla de glow acordada:
 * - ping seleccionado en falla            -> rojo
 * - cualquier otro ítem seleccionado falla -> ámbar
 * - todos los ítems seleccionados OK       -> verde
 * - sin ítems / sin lecturas todavía       -> gris neutro
 *
 * Si todavía no llegó ninguna lectura (primer poll), se mantiene neutro
 * para no mostrar falsos positivos durante la carga inicial.
 */
export function evaluateNodeHealth(
  node: Pick<TopologyNode, 'hoverItems'>,
  liveItemsMap: Record<string, LiveZabbixItemValue>
): NodeHealth {
  const items = node.hoverItems ?? [];
  if (items.length === 0) return NEUTRAL;

  const readings = items.map((item) => liveItemsMap[item.itemid]);
  const pending = readings.every((reading) => !reading);
  if (pending) {
    return {
      tone: 'neutral',
      hasItems: true,
      pending: true,
      pingState: 'none',
      failingItems: [],
    };
  }

  let pingFailed = false;
  let pingOk = false;
  const failingItems: string[] = [];

  items.forEach((item, index) => {
    const failed = isItemFailing(readings[index], item);
    const ping = isPingItem(item);
    if (failed) {
      failingItems.push(item.name || item.key || 'Ítem sin datos');
      if (ping) pingFailed = true;
    } else if (ping) {
      pingOk = true;
    }
  });

  const tone: NodeHealthTone = pingFailed ? 'crit' : failingItems.length > 0 ? 'warn' : 'ok';

  return {
    tone,
    hasItems: true,
    pending: false,
    pingState: pingFailed ? 'fail' : pingOk ? 'ok' : 'none',
    failingItems,
  };
}

export function isRackNode(node: Pick<TopologyNode, 'kind' | 'type'>): boolean {
  return node.kind === 'rack' || node.type === 'rack';
}

function statusToTone(status: TopologyNode['status']): NodeHealthTone {
  if (status === 'critical') return 'crit';
  if (status === 'warning' || status === 'degraded' || status === 'high' || status === 'medium') {
    return 'warn';
  }
  if (status === 'normal') return 'ok';
  return 'neutral';
}

/**
 * Salud agregada para un nodo rack multinodo.
 * Toma el peor estado entre sus hosts contenidos (crit > warn > ok > neutral).
 * Si algún hijo tiene ítems monitoreados, prioriza su evaluación viva; si no,
 * respeta su status operativo reportado por Zabbix.
 */
export function evaluateRackHealth(
  children: TopologyNode[],
  liveItemsMap: Record<string, LiveZabbixItemValue>
): NodeHealth {
  if (children.length === 0) return NEUTRAL;

  const priority: Record<NodeHealthTone, number> = {
    neutral: 0,
    ok: 1,
    warn: 2,
    crit: 3,
  };

  let worstTone: NodeHealthTone = 'neutral';
  let hasItems = false;
  let anyPending = false;
  let pingFailed = false;
  let pingOk = false;
  const failingItems: string[] = [];

  for (const child of children) {
    const childHealth = evaluateNodeHealth(child, liveItemsMap);
    let tone = childHealth.tone;
    if (childHealth.hasItems) {
      hasItems = true;
      if (childHealth.pending) anyPending = true;
      if (childHealth.pingState === 'fail') pingFailed = true;
      if (childHealth.pingState === 'ok') pingOk = true;
      for (const f of childHealth.failingItems) {
        failingItems.push(`${child.label}: ${f}`);
      }
    } else {
      tone = statusToTone(child.status);
    }

    const statusTone = statusToTone(child.status);
    if (priority[statusTone] > priority[tone]) {
      tone = statusTone;
    }

    if (priority[tone] > priority[worstTone]) {
      worstTone = tone;
    }
  }

  return {
    tone: worstTone,
    hasItems,
    pending: anyPending && worstTone === 'neutral',
    pingState: pingFailed ? 'fail' : pingOk ? 'ok' : 'none',
    failingItems,
  };
}
