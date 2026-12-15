import { TopologyNode } from '../types/monitoring';

type LabelSource = Pick<TopologyNode, 'label' | 'type' | 'role' | 'siteId' | 'shortLabel'>;

/**
 * Prefijos de equipo + modelo que en Zabbix se anteponen al nombre
 * ("SwCisco2960", "SWCiscoCBS250", "SWCiscoSG250"...).
 */
const DEVICE_PREFIX = /^(sw|swi|switch|rtr|rt|fw|srv|srvr|ap|wap|pc|nb|prn|prt|ups)[a-z]*\d/i;

const VENDOR_ONLY =
  /^(cisco|aruba|hpe?|mikrotik|ubiquiti|tp-?link|d-?link|juniper|fortinet|netgear|dell|zyxel|huawei|extreme)$/i;

const MAX_SHORT_LENGTH = 18;

function trimToLabel(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= MAX_SHORT_LENGTH) return clean;
  return `${clean.slice(0, MAX_SHORT_LENGTH - 1).trimEnd()}…`;
}

/**
 * Deriva una etiqueta corta y distintiva a partir del nombre real de Zabbix.
 * El nombre original no se modifica: se sigue mostrando en tooltip y panel.
 *
 *   "SwCisco2960-AXF-OficinaSistemas" -> "OficinaSistemas"
 *   "SwCisco3850-AXF-CORE"            -> "CORE"
 *   "Internet / WAN"                  -> "WAN"
 */
export function deriveShortLabel(node: LabelSource): string {
  const manual = node.shortLabel?.trim();
  if (manual) return manual;

  const raw = node.label.trim();
  if (!raw) return 'Nodo';

  if ((node.type === 'cloud' || node.role === 'border') && /internet|\bwan\b|\bisp\b/i.test(raw)) {
    return 'WAN';
  }

  const parts = raw
    .split(/[-_/|]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length <= 1) return trimToLabel(raw);

  const siteCode = node.siteId?.toUpperCase();
  const kept = parts.filter((part, index) => {
    if (index === 0 && DEVICE_PREFIX.test(part)) return false;
    if (siteCode && part.toUpperCase() === siteCode) return false;
    if (VENDOR_ONLY.test(part)) return false;
    return true;
  });

  const distinctive = kept.join(' ').trim() || parts[parts.length - 1];
  return trimToLabel(distinctive);
}
