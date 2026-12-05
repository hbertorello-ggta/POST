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

/**
 * Un ítem se considera en falla cuando:
 * - Zabbix lo marca como no soportado / error (state === 1)
 * - trae un mensaje de error
 * - no devolvió ningún valor (sin datos)
 */
export function isItemFailing(reading: LiveZabbixItemValue | undefined): boolean {
  if (!reading) return true;
  if (reading.state === 1) return true;
  if (reading.error && reading.error.trim().length > 0) return true;
  if (!hasReading(reading.value)) return true;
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
    const failed = isItemFailing(readings[index]);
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
