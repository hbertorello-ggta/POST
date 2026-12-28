import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Layers,
  Link as LinkIcon,
  ListTree,
  Maximize2,
  Monitor,
  Network,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Sliders,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  Device,
  DeviceType,
  Site,
  TopologyHoverItemBinding,
  TopologyLink,
  TopologyNode,
  ZabbixItemReading,
} from '../../types/monitoring';
import {
  buildInitialSiteTopology,
  clearLocalSiteTopology,
  evaluateLinkLiveState,
  formatZabbixReadingValue,
  LinkLiveEvaluation,
  loadLocalSiteTopology,
  mergeLiveDeviceStatusIntoNodes,
  saveLocalSiteTopology,
} from '../../lib/topologyStorage';
import {
  fetchHostHistory,
  fetchSiteTopologyRemote,
  fetchZabbixItemValuesBatch,
  LiveZabbixItemValue,
  resetSiteTopologyRemote,
  saveSiteTopologyRemote,
} from '../../lib/zabbixApi';
import { buildSyntheticItemsForDevice } from '../../lib/itemClassification';
import {
  evaluateNodeHealth,
  evaluateRackHealth,
  isRackNode,
  NodeHealthTone,
} from '../../lib/topologyNodeHealth';
import { resolveNodeSprite, TOPOLOGY_SPRITE_GROUPS } from '../../lib/topologyAssets';
import { StatusBadge } from '../common/StatusBadge';
import { DeviceIcon } from '../common/DeviceIcon';
import {
  ScreenPos,
  TopologyIsometricScene,
  TopologySceneHandle,
} from './TopologyIsometricScene';
import {
  LinkMetricItemPicker,
  NodeHoverItemPicker,
} from './TopologyItemPicker';
import { TopologyConfirmModals } from './TopologyConfirmModals';
import { computeTopDownLayout } from '../../lib/topologyLayout';
import { deriveShortLabel } from '../../lib/topologyLabels';

type PollIntervalOption = '1m' | '5m' | '10m' | 'Off';

/**
 * Icono lucide `rotate-cw-clock`. No existe en la version instalada de lucide-react,
 * asi que se replica con el mismo trazo oficial (24x24, stroke 2, linecap round).
 */
function RotateCwClockIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 7v5l4 2" />
      <path d="M16 8h5V3" />
      <path d="m21 8-2.3-2.3A9.7 9.7 0 0 0 12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}

const POLL_MS: Record<PollIntervalOption, number | null> = {
  '1m': 60_000,
  '5m': 300_000,
  '10m': 600_000,
  Off: null,
};

interface LogicalNodePreset {
  kind?: TopologyNode['kind'];
  type: DeviceType;
  role: TopologyNode['role'];
  label: string;
  sublabel: string;
  ip: string;
  spriteKey?: string;
}

const LOGICAL_NODE_PRESETS: LogicalNodePreset[] = [
  { kind: 'rack', type: 'rack', role: 'distribution', label: 'Rack (Multinodo)', sublabel: 'Contenedor de hosts', ip: 'Rack', spriteKey: 'rack-network-cabinet' },
  { type: 'cloud', role: 'border', label: 'Internet / WAN', sublabel: 'Salida Externa', ip: 'WAN' },
  { type: 'firewall', role: 'firewall', label: 'Firewall', sublabel: 'Perimetral', ip: '192.168.1.254' },
  { type: 'router', role: 'router', label: 'Router / ISP', sublabel: 'Enlace ISP', ip: '192.168.1.253' },
  { type: 'switch', role: 'core', label: 'Switch Core', sublabel: 'Core L3', ip: '192.168.1.1' },
  { type: 'switch', role: 'access', label: 'Switch Área', sublabel: 'Acceso PoE', ip: '192.168.1.10' },
  { type: 'server', role: 'server', label: 'Servidores', sublabel: 'Clúster', ip: '192.168.1.20' },
  { type: 'ap', role: 'ap', label: 'Access Points', sublabel: 'WiFi Corp', ip: '192.168.1.30' },
  { type: 'pc', role: 'other', label: 'PCs', sublabel: 'Estaciones', ip: 'DHCP' },
  { type: 'printer', role: 'other', label: 'Impresoras', sublabel: 'Red Oficina', ip: '192.168.1.40' },
  { type: 'ups', role: 'power_distribution', label: 'UPS', sublabel: 'Respaldo Eléctrico', ip: '192.168.1.50' },
];

interface LabelPillItem {
  id: string;
  text: string;
  sublabel: string;
  tone: NodeHealthTone;
  isSelected: boolean;
  isTarget: boolean;
  showSublabel: boolean;
  isRack?: boolean;
  rackCount?: number;
}

/**
 * Capa de píldoras de etiquetas sobre la escena.
 * Memoizada: las posiciones las escribe `applyLabelLayout` directo al DOM, así
 * que arrastrar un nodo no debe re-renderizar esta lista.
 */
const TopologyLabelLayer = React.memo(function TopologyLabelLayer({
  items,
  isConfigMode,
  connectingFromId,
  overlayRefs,
  onHoverNode,
  onHoverNodeEnd,
  onSelectNode,
  onOpenRack,
  onConnectStart,
}: {
  items: LabelPillItem[];
  isConfigMode: boolean;
  connectingFromId: string | null;
  overlayRefs: React.MutableRefObject<Map<string, HTMLDivElement>>;
  onHoverNode: (id: string) => void;
  onHoverNodeEnd: (id: string) => void;
  onSelectNode: (id: string) => void;
  onOpenRack: (id: string) => void;
  onConnectStart: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
}) {
  return (
    <>
      {items.map((item) => (
        <div
          key={item.id}
          ref={(el) => {
            if (el) overlayRefs.current.set(item.id, el);
            else overlayRefs.current.delete(item.id);
          }}
          style={{ left: 0, top: 0, opacity: 0 }}
          className="absolute will-change-transform flex flex-col items-center gap-1"
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              onMouseEnter={() => onHoverNode(item.id)}
              onMouseLeave={() => onHoverNodeEnd(item.id)}
              onClick={() => onSelectNode(item.id)}
              onDoubleClick={(e) => {
                if (item.isRack) {
                  e.stopPropagation();
                  onOpenRack(item.id);
                }
              }}
              className={`px-2.5 py-1 theme-card text-[11px] font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                item.isTarget
                  ? 'theme-btn-accent scale-110 ring-2 ring-[var(--accent-primary)]'
                  : item.isSelected
                  ? 'theme-card-elevated theme-text-primary ring-1 ring-[var(--accent-primary)]'
                  : 'theme-text-primary hover:border-[var(--accent-primary)]'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  item.tone === 'crit'
                    ? 'bg-[var(--status-crit-text)] shadow-[0_0_8px_var(--status-crit-border)]'
                    : item.tone === 'warn'
                    ? 'bg-[var(--status-warn-text)] shadow-[0_0_8px_var(--status-warn-border)]'
                    : item.tone === 'ok'
                    ? 'bg-[var(--status-ok-text)] shadow-[0_0_8px_var(--status-ok-border)]'
                    : 'bg-[var(--status-unknown-text)]'
                }`}
              />
              <span className="flex flex-col items-start min-w-0 leading-tight">
                <span className="max-w-[132px] truncate flex items-center gap-1">
                  <span className="truncate">{item.text}</span>
                  {item.isRack && (
                    <span className="px-1 py-0.2 rounded bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[9px] font-mono theme-text-accent shrink-0">
                      {item.rackCount ?? 0}
                    </span>
                  )}
                </span>
                {item.showSublabel && (
                  <span className="max-w-[132px] truncate text-[9px] font-normal theme-text-muted">
                    {item.sublabel}
                  </span>
                )}
              </span>
            </button>

            {item.isRack && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenRack(item.id);
                }}
                title="Entrar al rack (ver mini topología)"
                className="w-6 h-6 rounded-[var(--radius-button)] theme-card flex items-center justify-center theme-text-accent hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)] transition-all shadow-sm"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {isConfigMode && (
            <button
              type="button"
              onPointerDown={(e) => onConnectStart(item.id, e)}
              title="Hacé clic y arrastrá sin soltar hasta otro nodo para conectarlo"
              className={`w-6 h-6 rounded-full flex items-center justify-center border transition-all cursor-crosshair shadow-md ${
                connectingFromId === item.id
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-[var(--accent-primary)] scale-110'
                  : 'bg-[var(--bg-surface)] text-[var(--accent-primary)] border-[var(--border-color)] hover:bg-[var(--accent-primary)] hover:text-[var(--text-on-accent)]'
              }`}
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ))}
    </>
  );
});

/**
 * Lista de equipos Zabbix del panel de configuración.
 * Memoizada: mover un nodo re-renderiza la vista, pero no esta lista de 66 filas.
 */
const ConfigDeviceList = React.memo(function ConfigDeviceList({
  devices,
  addedIds,
  onAdd,
}: {
  devices: Device[];
  addedIds: Set<string>;
  onAdd: (device: Device) => void;
}) {
  return (
    <>
      {devices.map((d) => {
        const added = addedIds.has(d.id);
        return (
          <button
            key={d.id}
            onClick={() => onAdd(d)}
            disabled={added}
            className={`w-full px-2.5 py-2 rounded-[var(--radius-button)] border text-left transition-all ${
              added
                ? 'opacity-40 cursor-not-allowed theme-btn'
                : 'theme-btn hover:border-[var(--accent-primary)]'
            }`}
            style={{ contentVisibility: 'auto', containIntrinsicSize: '0 50px' }}
          >
            <div className="flex items-center gap-2">
              <DeviceIcon type={d.type} className="w-4 h-4 theme-text-accent shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold theme-text-primary truncate">
                  {d.name}
                </div>
                <div className="text-[9px] font-mono theme-text-muted truncate">
                  {d.ip} · {d.type}
                </div>
              </div>
              {added ? (
                <CheckCircle2 className="w-3.5 h-3.5 theme-text-accent shrink-0" />
              ) : (
                <Plus className="w-3.5 h-3.5 theme-text-accent shrink-0" />
              )}
            </div>
          </button>
        );
      })}
    </>
  );
});

/** Minigráfico de actividad: memoizado para no recrear Recharts en cada arrastre. */
const TrafficHistoryChart = React.memo(function TrafficHistoryChart({
  points,
}: {
  points: { time: string; value: number }[];
}) {
  return (
    <div className="h-24 w-full text-[var(--accent-primary)]">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points}>
          <XAxis dataKey="time" hide />
          <YAxis hide />
          <RechartsTooltip
            contentStyle={{
              backgroundColor: 'var(--bg-surface-elevated)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: '11px',
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="currentColor"
            strokeWidth={2}
            fill="currentColor"
            fillOpacity={0.35}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

interface NetworkTopologyViewProps {
  site: Site;
  allSiteDevices: Device[];
  onSelectDevice: (device: Device) => void;
  onBackToSite: () => void;
  canEdit: boolean;
}

export const NetworkTopologyView: React.FC<NetworkTopologyViewProps> = ({
  site,
  allSiteDevices,
  onSelectDevice,
  onBackToSite,
  canEdit,
}) => {
  // Garantiza respeto absoluto a las coordenadas (x, y) persistidas,
  // asignando fallback únicamente si algún nodo puntual viniera corrupto/sin coordenadas.
  const sanitizePersistedCoordinates = useCallback(
    (rawNodes: TopologyNode[]): TopologyNode[] =>
      rawNodes.map((n, idx) => ({
        ...n,
        x: typeof n.x === 'number' && Number.isFinite(n.x) ? n.x : 300 + (idx % 5) * 140,
        y: typeof n.y === 'number' && Number.isFinite(n.y) ? n.y : 200 + Math.floor(idx / 5) * 160,
      })),
    []
  );

  // Layout guardado (posiciones manuales)
  const [nodes, setNodes] = useState<TopologyNode[]>(() => {
    const saved = loadLocalSiteTopology(site.id);
    const base = saved
      ? sanitizePersistedCoordinates(saved.nodes)
      : buildInitialSiteTopology(site.id, allSiteDevices).nodes;
    return mergeLiveDeviceStatusIntoNodes(base, allSiteDevices);
  });
  const [links, setLinks] = useState<TopologyLink[]>(() => {
    const saved = loadLocalSiteTopology(site.id);
    return saved
      ? saved.links
      : buildInitialSiteTopology(site.id, allSiteDevices).links;
  });

  // Modo Configuración
  const [isConfigMode, setIsConfigMode] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const configSnapshotRef = useRef<{ nodes: TopologyNode[]; links: TopologyLink[] } | null>(null);
  const isConfigModeRef = useRef(isConfigMode);
  isConfigModeRef.current = isConfigMode;
  const [configTab, setConfigTab] = useState<'hosts' | 'presets'>('hosts');
  const [hostSearch, setHostSearch] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [customIp, setCustomIp] = useState('');

  // Selección, hover y drill-down de racks multinodo
  const [activeRackId, setActiveRackId] = useState<string | null>(null);
  const [showTreePanel, setShowTreePanel] = useState(false);
  const [expandedRackIds, setExpandedRackIds] = useState<Record<string, boolean>>({});
  const [rackAssignChoice, setRackAssignChoice] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredLinkId, setHoveredLinkId] = useState<string | null>(null);
  const [showNodeItemPicker, setShowNodeItemPicker] = useState(false);

  // FASE 1: Modales de confirmación (Ordenar / Reset)
  const [isOrderingOpen, setIsOrderingOpen] = useState(false);
  const [isResettingOpen, setIsResettingOpen] = useState(false);

  // Polling e ítems vivos de Zabbix
  const [pollInterval, setPollInterval] = useState<PollIntervalOption>('5m');
  const [isRefreshingItems, setIsRefreshingItems] = useState(false);
  const [liveItemsMap, setLiveItemsMap] = useState<Record<string, LiveZabbixItemValue>>({});
  const [trafficHistoryPoints, setTrafficHistoryPoints] = useState<{ time: string; value: number }[]>([]);

  // Cámara 3D y Zoom
  const sceneRef = useRef<TopologySceneHandle>(null);
  const [zoomPercent, setZoomPercent] = useState(100);

  // Nivel de detalle de las etiquetas según el zoom relativo al encaje.
  // De lejos solo se ven los equipos (y las etiquetas importantes); de cerca,
  // el alias corto y, al máximo, el detalle del modelo/IP.
  const labelMode: 'minimal' | 'compact' | 'detailed' =
    zoomPercent < 60 ? 'minimal' : zoomPercent < 115 ? 'compact' : 'detailed';

  // Drag-to-connect desde la flechita inferior de cada nodo
  const [connectingFromId, setConnectingFromId] = useState<string | null>(null);
  const [connectCursor, setConnectCursor] = useState<{ x: number; y: number } | null>(null);
  const [connectTargetId, setConnectTargetId] = useState<string | null>(null);
  // Superficie de la escena: mismo espacio de coordenadas que el overlay SVG y
  // las posiciones proyectadas (latestNodeScreensRef). NO usar viewportRef, que
  // apunta al contenedor raíz (incluye el header) y produce el desfase del puntero.
  const sceneSurfaceRef = useRef<HTMLDivElement>(null);
  const connectLineRef = useRef<SVGLineElement>(null);
  const connectDotRef = useRef<SVGCircleElement>(null);
  const connectFrameRef = useRef<number | null>(null);

  // Referencias DOM proyectadas 3D -> 2D para 60fps sin re-renders
  const latestNodeScreensRef = useRef<Record<string, ScreenPos>>({});
  const latestLinkScreensRef = useRef<Record<string, ScreenPos>>({});
  const nodeOverlayRefs = useRef(new Map<string, HTMLDivElement>());
  const nodeTooltipRef = useRef<HTMLDivElement>(null);
  const linkTooltipRef = useRef<HTMLDivElement>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(null), 2600);
  }, []);

  // Hidrata topología del sitio al cambiar de sitio (sin reordenar automáticamente)
  useEffect(() => {
    let active = true;
    const local = loadLocalSiteTopology(site.id);
    const initial = local
      ? { nodes: sanitizePersistedCoordinates(local.nodes), links: local.links }
      : buildInitialSiteTopology(site.id, allSiteDevices);
    setNodes(mergeLiveDeviceStatusIntoNodes(initial.nodes, allSiteDevices));
    setLinks(initial.links);
    setActiveRackId(null);
    setSelectedNodeId(null);
    setSelectedLinkId(null);
    setIsConfigMode(false);
    setHasUnsavedChanges(false);
    configSnapshotRef.current = null;

    fetchSiteTopologyRemote(site.id).then((remote) => {
      if (!active) return;
      if (remote.persisted && Array.isArray(remote.nodes) && remote.nodes.length > 0) {
        const sanitized = sanitizePersistedCoordinates(remote.nodes);
        const merged = mergeLiveDeviceStatusIntoNodes(sanitized, allSiteDevices);
        setNodes(merged);
        setLinks(remote.links ?? []);
        saveLocalSiteTopology(site.id, merged, remote.links ?? []);
      }
    });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.id]);

  // Cada sitio arranca con la cámara isométrica ajustada a sus nodos.
  useEffect(() => {
    sceneRef.current?.resetCamera();
  }, [site.id]);

  // Sincroniza estado vivo de dispositivos cuando llega polling del dashboard
  useEffect(() => {
    setNodes((prev) => mergeLiveDeviceStatusIntoNodes(prev, allSiteDevices));
  }, [allSiteDevices]);

  // Espejos del estado para handlers estables (evitan re-renders por identidad).
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const linksRef = useRef(links);
  linksRef.current = links;

  // Auto-guarda cambios en localStorage y debounced en PostgreSQL
  // (desactivado mientras Modo Configuración está activo; ahí se guarda solo al confirmar)
  const saveTimerRef = useRef<number | null>(null);
  const persistTopology = useCallback(
    (nextNodes: TopologyNode[], nextLinks: TopologyLink[], immediate = false) => {
      if (isConfigModeRef.current) {
        setHasUnsavedChanges(true);
        return;
      }
      saveLocalSiteTopology(site.id, nextNodes, nextLinks);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const commit = async () => {
        try {
          await saveSiteTopologyRemote(site.id, nextNodes, nextLinks);
        } catch {
          // silencioso: el guardado local ya está hecho
        }
      };
      if (immediate) {
        void commit();
      } else {
        saveTimerRef.current = window.setTimeout(() => void commit(), 1200);
      }
    },
    [site.id]
  );

  // Calcula los ítems a monitorear (hover items de nodos + bindings de links)
  const trackedItemIds = useMemo(() => {
    const ids = new Set<string>();
    for (const node of nodes) {
      for (const hi of node.hoverItems ?? []) ids.add(hi.itemid);
    }
    for (const link of links) {
      if (link.metricBinding) ids.add(link.metricBinding.itemid);
    }
    return Array.from(ids);
  }, [nodes, links]);

  // Clave estable: mover un nodo cambia el array pero no los ítems. El polling
  // depende de la clave, no del array, para no re-lanzar requests al arrastrar.
  const trackedItemKey = trackedItemIds.join(',');
  const trackedItemIdsRef = useRef<string[]>(trackedItemIds);
  trackedItemIdsRef.current = trackedItemIds;

  const seedLiveItems = useCallback((items: ZabbixItemReading[], hostid: string) => {
    setLiveItemsMap((prev) => {
      const next = { ...prev };
      for (const it of items) {
        next[it.itemid] = { ...it, hostid, state: (it as LiveZabbixItemValue).state ?? 0 } as LiveZabbixItemValue;
      }
      return next;
    });
  }, []);

  // Identidad estable: lee los ítems desde un ref, así mover/editar nodos no
  // recrea el callback ni reinicia el intervalo de polling.
  const refreshTrackedItems = useCallback(
    async (force: boolean) => {
      const ids = trackedItemIdsRef.current;
      if (ids.length === 0) return;
      setIsRefreshingItems(true);
      try {
        const res = await fetchZabbixItemValuesBatch(ids, force);
        setLiveItemsMap((prev) => {
          const next = { ...prev };
          for (const it of res.items) {
            next[it.itemid] = it;
          }
          return next;
        });
      } catch {
        // silencioso: mantiene valores previos
      } finally {
        setIsRefreshingItems(false);
      }
    },
    []
  );

  useEffect(() => {
    if (trackedItemIds.length === 0) return;
    setLiveItemsMap((prev) => {
      let next: Record<string, LiveZabbixItemValue> | null = null;
      for (const id of trackedItemIds) {
        if (!prev[id]) {
          next = next ?? { ...prev };
          next[id] = {
            itemid: id,
            key: '',
            name: 'Cargando…',
            value: '',
            hostid: '',
            state: 0,
          } as LiveZabbixItemValue;
        }
      }
      return next ?? prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackedItemKey]);

  useEffect(() => {
    void refreshTrackedItems(false);
    const ms = POLL_MS[pollInterval];
    if (!ms) return;
    const t = window.setInterval(() => void refreshTrackedItems(false), ms);
    return () => window.clearInterval(t);
  }, [refreshTrackedItems, pollInterval, trackedItemKey]);

  // Agrupación por rack y vista activa (plano general vs. mini topología del rack)
  const rackChildrenMap = useMemo(() => {
    const map = new Map<string, TopologyNode[]>();
    for (const node of nodes) {
      if (!node.parentRackId) continue;
      const list = map.get(node.parentRackId) ?? [];
      list.push(node);
      map.set(node.parentRackId, list);
    }
    return map;
  }, [nodes]);

  const rackNodes = useMemo(() => nodes.filter((n) => isRackNode(n)), [nodes]);

  const activeRack = useMemo(
    () => (activeRackId ? nodes.find((n) => n.id === activeRackId && isRackNode(n)) ?? null : null),
    [nodes, activeRackId]
  );

  useEffect(() => {
    if (activeRackId && !activeRack) {
      setActiveRackId(null);
    }
  }, [activeRackId, activeRack]);

  const visibleNodes = useMemo(() => {
    if (activeRack) {
      return rackChildrenMap.get(activeRack.id) ?? [];
    }
    return nodes.filter((n) => !n.parentRackId);
  }, [activeRack, nodes, rackChildrenMap]);

  const visibleLinks = useMemo(() => {
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    if (activeRack) {
      const memberIds = new Set((rackChildrenMap.get(activeRack.id) ?? []).map((n) => n.id));
      return links.filter((l) => memberIds.has(l.sourceNodeId) && memberIds.has(l.targetNodeId));
    }
    const seenPairs = new Set<string>();
    const projected: TopologyLink[] = [];
    for (const link of links) {
      const srcNode = nodeById.get(link.sourceNodeId);
      const tgtNode = nodeById.get(link.targetNodeId);
      if (!srcNode || !tgtNode) continue;
      const srcId = srcNode.parentRackId ?? srcNode.id;
      const tgtId = tgtNode.parentRackId ?? tgtNode.id;
      if (srcId === tgtId) continue; // enlace interno de un rack: solo se ve al entrar al rack
      const pairKey = srcId < tgtId ? `${srcId}::${tgtId}` : `${tgtId}::${srcId}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      if (srcId !== link.sourceNodeId || tgtId !== link.targetNodeId) {
        projected.push({ ...link, sourceNodeId: srcId, targetNodeId: tgtId });
      } else {
        projected.push(link);
      }
    }
    return projected;
  }, [activeRack, links, nodes, rackChildrenMap]);

  const openRack = useCallback((rackId: string) => {
    setActiveRackId(rackId);
    setSelectedNodeId(null);
    setSelectedLinkId(null);
    setHoveredNodeId(null);
    setHoveredLinkId(null);
    setShowNodeItemPicker(false);
    window.requestAnimationFrame(() => sceneRef.current?.resetCamera());
  }, []);

  const exitRack = useCallback(() => {
    setActiveRackId(null);
    setSelectedNodeId(null);
    setSelectedLinkId(null);
    setHoveredNodeId(null);
    setHoveredLinkId(null);
    setShowNodeItemPicker(false);
    window.requestAnimationFrame(() => sceneRef.current?.resetCamera());
  }, []);

  // Evaluación en vivo de cada conexión (activo >0, estático 0, error rojo)
  const linkEvalMap = useMemo(() => {
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const map: Record<string, LinkLiveEvaluation> = {};
    for (const link of links) {
      const src = nodeMap.get(link.sourceNodeId);
      const tgt = nodeMap.get(link.targetNodeId);
      map[link.id] = evaluateLinkLiveState(link, liveItemsMap, src?.status, tgt?.status);
    }
    return map;
  }, [links, nodes, liveItemsMap]);

  // Glow por nodo según los ítems que el usuario eligió para ese nodo (y agregado para racks).
  // Rojo: falla el ping. Ámbar: falla otro ítem. Verde: todo OK. Gris: sin ítems / sin lectura.
  const nodeHealthMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof evaluateNodeHealth>> = {};
    for (const node of nodes) {
      if (!isRackNode(node)) {
        map[node.id] = evaluateNodeHealth(node, liveItemsMap);
      }
    }
    for (const rack of rackNodes) {
      map[rack.id] = evaluateRackHealth(rackChildrenMap.get(rack.id) ?? [], liveItemsMap);
    }
    return map;
  }, [nodes, rackNodes, rackChildrenMap, liveItemsMap]);

  // Metadatos de etiqueta: alias corto, prioridad y detalle según zoom.
  // La prioridad decide qué etiqueta sobrevive cuando dos se superponen.
  const labelMetaMap = useMemo(() => {
    const map = new Map<
      string,
      { text: string; sublabel: string; priority: number; detailed: boolean }
    >();
    const detailed = labelMode === 'detailed';
    for (const node of visibleNodes) {
      const health = nodeHealthMap[node.id]?.tone;
      let priority = 100;
      if (
        isRackNode(node) ||
        node.role === 'core' ||
        node.role === 'border' ||
        node.role === 'firewall' ||
        node.role === 'router'
      ) {
        priority = 500;
      }
      if (health === 'warn') priority = Math.max(priority, 600);
      if (health === 'crit') priority = Math.max(priority, 700);
      if (connectTargetId === node.id) priority = 800;
      if (hoveredNodeId === node.id) priority = 900;
      if (selectedNodeId === node.id) priority = 1000;
      map.set(node.id, {
        text: deriveShortLabel(node),
        sublabel: isRackNode(node)
          ? `${(rackChildrenMap.get(node.id) ?? []).length} equipos`
          : node.sublabel || node.ip,
        priority,
        detailed,
      });
    }
    return map;
  }, [visibleNodes, rackChildrenMap, nodeHealthMap, labelMode, hoveredNodeId, selectedNodeId, connectTargetId]);

  // Etiqueta del nodo mientras se arrastra: se posiciona por DOM a partir de la
  // última proyección conocida + delta de mundo * zoom. Sin re-render.
  const labelDragRef = useRef<{ id: string; baseX: number; baseY: number; above: boolean } | null>(
    null
  );
  const handleNodeDragFrame = useCallback(
    (nodeId: string, dxWorld: number, dyWorld: number, zoom: number) => {
      const el = nodeOverlayRefs.current.get(nodeId);
      const base = latestNodeScreensRef.current[nodeId];
      if (!el || !base) return;
      let drag = labelDragRef.current;
      if (!drag || drag.id !== nodeId) {
        drag = { id: nodeId, baseX: base.x, baseY: base.y, above: Boolean(base.above) };
        labelDragRef.current = drag;
      }
      const x = drag.baseX + dxWorld * zoom;
      const y = drag.baseY + dyWorld * zoom;
      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
      el.style.zIndex = '1000';
      el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, ${
        drag.above ? '-100%' : '0'
      })`;
    },
    []
  );

  // Píldoras de etiquetas: datos estables durante el arrastre (la posición la
  // escribe `applyLabelLayout` en el DOM). La clave resume todo lo que cambia el
  // contenido visual de la etiqueta.
  const labelItemsKey = useMemo(
    () =>
      visibleNodes
        .map((n) => {
          const meta = labelMetaMap.get(n.id);
          const rackCount = isRackNode(n) ? (rackChildrenMap.get(n.id) ?? []).length : 0;
          return `${n.id}|${nodeHealthMap[n.id]?.tone ?? 'neutral'}|${meta?.text ?? ''}|${
            meta?.sublabel ?? ''
          }|${selectedNodeId === n.id ? 1 : 0}|${connectTargetId === n.id ? 1 : 0}|${rackCount}`;
        })
        .join(';'),
    [visibleNodes, rackChildrenMap, labelMetaMap, nodeHealthMap, selectedNodeId, connectTargetId]
  );
  const labelItems = useMemo<LabelPillItem[]>(
    () =>
      visibleNodes.map((n) => {
        const meta = labelMetaMap.get(n.id);
        const rack = isRackNode(n);
        return {
          id: n.id,
          text: meta?.text ?? deriveShortLabel(n),
          sublabel: meta?.sublabel ?? n.ip ?? '',
          tone: nodeHealthMap[n.id]?.tone ?? 'neutral',
          isSelected: selectedNodeId === n.id,
          isTarget: connectTargetId === n.id,
          showSublabel: labelMode === 'detailed' && Boolean(meta?.sublabel),
          isRack: rack,
          rackCount: rack ? (rackChildrenMap.get(n.id) ?? []).length : undefined,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [labelItemsKey]
  );
  const handleLabelHover = useCallback((id: string) => setHoveredNodeId(id), []);
  const handleLabelHoverEnd = useCallback(
    (id: string) => setHoveredNodeId((prev) => (prev === id ? null : prev)),
    []
  );
  const handleLabelSelect = useCallback((id: string) => {
    setSelectedNodeId(id);
    setSelectedLinkId(null);
    setShowNodeItemPicker(false);
  }, []);
  const handleConnectStart = useCallback(
    (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      const rect = sceneSurfaceRef.current?.getBoundingClientRect();
      setConnectingFromId(id);
      if (rect) {
        setConnectCursor({ x: event.clientX - rect.left, y: event.clientY - rect.top });
      }
    },
    []
  );

  const clampNumber = useCallback(
    (value: number, min: number, max: number) => Math.min(max, Math.max(min, value)),
    []
  );

  // Aplica posición, recorte de bordes y anticolisión de etiquetas sin
  // re-renderizar React en cada frame de pan/zoom.
  const applyLabelLayout = useCallback(
    (screens: Record<string, ScreenPos>) => {
      const surface = sceneSurfaceRef.current;
      const surfaceWidth = surface?.clientWidth ?? 0;

      const entries = Object.entries(screens).sort((a, b) => {
        const pa = labelMetaMap.get(a[0])?.priority ?? 0;
        const pb = labelMetaMap.get(b[0])?.priority ?? 0;
        if (pb !== pa) return pb - pa;
        return a[1].y - b[1].y;
      });

      const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];

      for (const [id, pos] of entries) {
        const el = nodeOverlayRefs.current.get(id);
        const meta = labelMetaMap.get(id);
        if (!el) continue;

        if (!pos.visible || !meta || (labelMode === 'minimal' && meta.priority < 500)) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const textWidth = Math.min(136, 30 + meta.text.length * 6.1);
        const sublabelWidth = meta.detailed
          ? Math.min(136, 30 + meta.sublabel.length * 4.9)
          : 0;
        const width = Math.max(72, textWidth, sublabelWidth);
        const height = meta.detailed ? 36 : 22;
        const half = width / 2;
        const x =
          surfaceWidth > 0
            ? clampNumber(pos.x, half + 8, Math.max(half + 8, surfaceWidth - half - 8))
            : pos.x;
        const top = pos.above ? pos.y - height : pos.y;
        const box = { x1: x - half, y1: top, x2: x + half, y2: top + height };

        const overlaps = placed.some(
          (other) =>
            box.x1 < other.x2 + 4 &&
            box.x2 > other.x1 - 4 &&
            box.y1 < other.y2 + 4 &&
            box.y2 > other.y1 - 4
        );
        if (overlaps) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        placed.push(box);
        el.style.zIndex = String(Math.round(meta.priority));
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${x}px, ${pos.y}px, 0) translate(-50%, ${
          pos.above ? '-100%' : '0'
        })`;
      }
    },
    [clampNumber, labelMetaMap, labelMode]
  );

  // Al cambiar el nivel de detalle o la selección/hover hay que reevaluar
  // visibilidad y colisiones con las últimas posiciones proyectadas.
  useEffect(() => {
    applyLabelLayout(latestNodeScreensRef.current);
  }, [applyLabelLayout, hoveredNodeId, selectedNodeId, connectTargetId]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );
  const selectedLink = useMemo(
    () => links.find((l) => l.id === selectedLinkId) ?? null,
    [links, selectedLinkId]
  );

  const hasDetailsPanel = Boolean(selectedNode || selectedLink);

  const selectedDevice = useMemo(
    () =>
      selectedNode?.deviceId
        ? allSiteDevices.find((d) => d.id === selectedNode.deviceId) ?? null
        : null,
    [selectedNode, allSiteDevices]
  );

  // Carga serie histórica para el mini gráfico del panel derecho "Detalles del Nodo"
  useEffect(() => {
    let active = true;
    if (!selectedNode?.deviceId) {
      setTrafficHistoryPoints([]);
      return;
    }
    void (async () => {
      try {
        const res = await fetchHostHistory(selectedNode.deviceId!, '1h');
        if (!active) return;
        if (res.points?.length) {
          setTrafficHistoryPoints(res.points.slice(-14).map((p) => ({ time: p.time, value: p.value })));
        } else {
          const synthetic = selectedNode.deviceId
            ? buildSyntheticItemsForDevice((allSiteDevices.find((d) => d.id === selectedNode.deviceId) ?? null) as unknown as Device)
            : [];
          const base = synthetic.length > 0 ? 40 : 20;
          setTrafficHistoryPoints(
            Array.from({ length: 12 }, (_, i) => ({
              time: `-${(11 - i) * 5}m`,
              value: Math.max(1, Math.round(base + Math.sin(i) * base * 0.3)),
            }))
          );
        }
      } catch {
        if (active) setTrafficHistoryPoints([]);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode?.deviceId]);

  // Proyección 3D -> 2D directa al DOM para cero lag al orbitar/hacer zoom
  const handleProjectPositions = useCallback(
    (nodeScreens: Record<string, ScreenPos>, linkScreens: Record<string, ScreenPos>) => {
      latestNodeScreensRef.current = nodeScreens;
      latestLinkScreensRef.current = linkScreens;

      applyLabelLayout(nodeScreens);

      if (hoveredNodeId && nodeTooltipRef.current) {
        const pos = nodeScreens[hoveredNodeId];
        if (pos?.visible) {
          nodeTooltipRef.current.style.opacity = '1';
          nodeTooltipRef.current.style.transform = `translate3d(${pos.x}px, ${Math.max(
            18,
            pos.y - 108
          )}px, 0) translate(-50%, -100%)`;
        } else {
          nodeTooltipRef.current.style.opacity = '0';
        }
      }

      if (hoveredLinkId && linkTooltipRef.current) {
        const pos = linkScreens[hoveredLinkId];
        if (pos?.visible) {
          linkTooltipRef.current.style.opacity = '1';
          linkTooltipRef.current.style.transform = `translate3d(${pos.x}px, ${Math.max(
            24,
            pos.y - 14
          )}px, 0) translate(-50%, -100%)`;
        } else {
          linkTooltipRef.current.style.opacity = '0';
        }
      }
    },
    [applyLabelLayout, hoveredNodeId, hoveredLinkId]
  );

  // Manejo de arrastre de conexión desde la flechita inferior de un nodo
  useEffect(() => {
    if (!connectingFromId) return;

    const findTargetAtClient = (clientX: number, clientY: number): string | null => {
      const rect = sceneSurfaceRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;

      let closestId: string | null = null;
      let bestDist = 78; // radio cómodo alrededor del nodo proyectado
      for (const [id, pos] of Object.entries(latestNodeScreensRef.current)) {
        if (id === connectingFromId || !pos.visible) continue;
        // El centro visual del hardware está ~36px arriba de la píldora inferior
        const dx = localX - pos.x;
        const dy = localY - (pos.y - 36);
        const dist = Math.hypot(dx, dy);
        if (dist < bestDist) {
          bestDist = dist;
          closestId = id;
        }
      }
      return closestId;
    };

    // La línea y el punto se actualizan directo en el DOM a 60fps sin re-renders;
    // React sólo re-renderiza cuando cambia el nodo objetivo detectado.
    let pendingEvent: PointerEvent | null = null;
    let lastTargetId: string | null = null;

    const applyFrame = () => {
      connectFrameRef.current = null;
      const ev = pendingEvent;
      if (!ev) return;
      pendingEvent = null;

      const rect = sceneSurfaceRef.current?.getBoundingClientRect();
      if (rect) {
        const x = ev.clientX - rect.left;
        const y = ev.clientY - rect.top;
        connectLineRef.current?.setAttribute('x2', String(x));
        connectLineRef.current?.setAttribute('y2', String(y));
        connectDotRef.current?.setAttribute('cx', String(x));
        connectDotRef.current?.setAttribute('cy', String(y));
      }

      const targetId = findTargetAtClient(ev.clientX, ev.clientY);
      if (targetId !== lastTargetId) {
        lastTargetId = targetId;
        setConnectTargetId(targetId);
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      pendingEvent = ev;
      if (connectFrameRef.current == null) {
        connectFrameRef.current = requestAnimationFrame(applyFrame);
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (connectFrameRef.current != null) {
        cancelAnimationFrame(connectFrameRef.current);
        connectFrameRef.current = null;
      }
      pendingEvent = null;
      const targetId = findTargetAtClient(ev.clientX, ev.clientY);
      if (targetId && targetId !== connectingFromId) {
        const exists = links.some(
          (l) =>
            (l.sourceNodeId === connectingFromId && l.targetNodeId === targetId) ||
            (l.sourceNodeId === targetId && l.targetNodeId === connectingFromId)
        );
        if (exists) {
          showToast('Ya existe una conexión entre esos dos nodos.');
        } else {
          const newLink: TopologyLink = {
            id: `link-${Date.now()}`,
            siteId: site.id,
            sourceNodeId: connectingFromId,
            sourcePort: 'Puerto',
            targetNodeId: targetId,
            targetPort: 'Puerto',
            speed: '1 Gbps',
            status: 'normal',
            trafficRxMbps: 0,
            trafficTxMbps: 0,
            errors: 0,
            vlan: 'Enlace manual',
            isManual: true,
            discoveryProtocol: 'Manual',
          };
          const nextLinks = [...links, newLink];
          setLinks(nextLinks);
          persistTopology(nodes, nextLinks, true);
          setSelectedLinkId(newLink.id);
          setSelectedNodeId(null);
          showToast('Conexión creada. Podés elegir el ítem de tráfico en el panel derecho.');
        }
      }
      setConnectingFromId(null);
      setConnectCursor(null);
      setConnectTargetId(null);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (connectFrameRef.current != null) {
        cancelAnimationFrame(connectFrameRef.current);
        connectFrameRef.current = null;
      }
    };
  }, [connectingFromId, links, nodes, persistTopology, showToast, site.id]);

  // Acciones de edición de nodos y enlaces
  // Arrastre: el estado solo recibe la posición final (la escena mueve sprite,
  // enlaces y etiqueta por DOM). Guardar en localStorage/PostgreSQL en cada
  // pointermove congelaba el arrastre.
  const moveSaveTimerRef = useRef<number | null>(null);
  const pendingMoveRef = useRef<{ nodes: TopologyNode[]; links: TopologyLink[] } | null>(null);

  const flushPendingMove = useCallback(() => {
    if (moveSaveTimerRef.current) {
      window.clearTimeout(moveSaveTimerRef.current);
      moveSaveTimerRef.current = null;
    }
    const pending = pendingMoveRef.current;
    pendingMoveRef.current = null;
    if (pending) persistTopology(pending.nodes, pending.links);
  }, [persistTopology]);

  useEffect(() => {
    return () => {
      if (moveSaveTimerRef.current) window.clearTimeout(moveSaveTimerRef.current);
      const pending = pendingMoveRef.current;
      pendingMoveRef.current = null;
      if (pending) saveLocalSiteTopology(site.id, pending.nodes, pending.links);
    };
  }, [site.id]);

  const handleMoveNode = useCallback(
    (nodeId: string, x: number, y: number) => {
      labelDragRef.current = null;
      setNodes((prev) => {
        const current = prev.find((n) => n.id === nodeId);
        if (current && current.x === x && current.y === y) return prev;
        const next = prev.map((n) => (n.id === nodeId ? { ...n, x, y } : n));
        pendingMoveRef.current = { nodes: next, links };
        return next;
      });
      if (moveSaveTimerRef.current) window.clearTimeout(moveSaveTimerRef.current);
      moveSaveTimerRef.current = window.setTimeout(flushPendingMove, 320);
    },
    [flushPendingMove, links]
  );

  // Hosts disponibles para agregar en Modo Configuración.
  // La clave evita recrear el Set en cada arrastre (solo cambia si cambia el set real).
  const alreadyAddedDeviceIdsKey = useMemo(
    () =>
      Array.from(new Set(nodes.map((n) => n.deviceId).filter(Boolean) as string[]))
        .sort()
        .join(','),
    [nodes]
  );
  const alreadyAddedDeviceIds = useMemo(
    () =>
      new Set<string>(alreadyAddedDeviceIdsKey ? alreadyAddedDeviceIdsKey.split(',') : []),
    [alreadyAddedDeviceIdsKey]
  );

  const handleAddDeviceNode = useCallback((device: Device) => {
    if (nodesRef.current.some((n) => n.deviceId === device.id)) return;
    const siblingCount = activeRackId
      ? nodesRef.current.filter((n) => n.parentRackId === activeRackId).length
      : 0;
    const newNode: TopologyNode = {
      id: `node-${device.id}`,
      deviceId: device.id,
      siteId: site.id,
      kind: 'host',
      parentRackId: activeRackId ?? undefined,
      label: customLabel.trim() || device.name,
      sublabel: device.model || device.type.toUpperCase(),
      modelName: device.model,
      type: device.type,
      role: inferRoleFromDevice(device),
      x: activeRackId ? 240 + (siblingCount % 3) * 220 : Math.round(300 + Math.random() * 360),
      y: activeRackId ? 140 + Math.floor(siblingCount / 3) * 180 : Math.round(200 + Math.random() * 240),
      status: device.status,
      ip: device.ip || 'Sin IP',
      portsTotal: device.telemetry.portsTotal ?? device.telemetry.totalPorts,
      portsActive: device.telemetry.portsActive ?? device.telemetry.activePortsCount,
    };
    const nextNodes = [...nodesRef.current, newNode];
    setNodes(nextNodes);
    persistTopology(nextNodes, linksRef.current, true);
    setSelectedNodeId(newNode.id);
    setCustomLabel('');
    setCustomIp('');
    showToast(
      activeRackId
        ? `Equipo ${device.name} agregado dentro del rack.`
        : `Equipo ${device.name} agregado al plano.`
    );
  }, [activeRackId, customLabel, persistTopology, showToast, site.id]);

  const handleAddPresetNode = (preset: LogicalNodePreset) => {
    if (preset.kind === 'rack' && activeRackId) {
      showToast('No podés agregar un rack dentro de otro rack. Volvé al plano general.');
      return;
    }
    const siblingCount = activeRackId
      ? nodes.filter((n) => n.parentRackId === activeRackId).length
      : 0;
    const isRack = preset.kind === 'rack' || preset.type === 'rack';
    const newNode: TopologyNode = {
      id: isRack ? `node-rack-${Date.now()}` : `node-logical-${Date.now()}`,
      siteId: site.id,
      kind: preset.kind ?? 'logical',
      parentRackId: !isRack && activeRackId ? activeRackId : undefined,
      label: customLabel.trim() || preset.label,
      sublabel: preset.sublabel,
      modelName: preset.sublabel,
      type: preset.type,
      role: preset.role,
      spriteKey: preset.spriteKey,
      x: activeRackId ? 240 + (siblingCount % 3) * 220 : Math.round(300 + Math.random() * 360),
      y: activeRackId ? 140 + Math.floor(siblingCount / 3) * 180 : Math.round(200 + Math.random() * 240),
      status: 'normal',
      ip: customIp.trim() || preset.ip,
    };
    const nextNodes = [...nodes, newNode];
    setNodes(nextNodes);
    persistTopology(nextNodes, links, true);
    setSelectedNodeId(newNode.id);
    setCustomLabel('');
    setCustomIp('');
    showToast(
      isRack
        ? `Rack "${newNode.label}" creado. Doble clic o "Entrar al rack" para agregar sus equipos.`
        : activeRackId
        ? `Nodo ${newNode.label} agregado dentro del rack.`
        : `Nodo lógico ${newNode.label} agregado.`
    );
  };

  const handleUpdateNodeHoverItems = (nodeId: string, hoverItems: TopologyHoverItemBinding[]) => {
    const nextNodes = nodes.map((n) => (n.id === nodeId ? { ...n, hoverItems } : n));
    setNodes(nextNodes);
    persistTopology(nextNodes, links, true);
  };

  const handleUpdateNodeMeta = (nodeId: string, patch: Partial<TopologyNode>) => {
    setNodes((prev) => {
      const next = prev.map((n) => (n.id === nodeId ? { ...n, ...patch } : n));
      persistTopology(next, links);
      return next;
    });
  };

  const handleAssignNodeToRack = (nodeId: string, rackId: string | undefined) => {
    const existingChildren = rackId
      ? nodes.filter((n) => n.parentRackId === rackId && n.id !== nodeId)
      : [];
    const idx = existingChildren.length;
    const nextNodes = nodes.map((n) => {
      if (n.id !== nodeId) return n;
      if (rackId && !n.parentRackId) {
        return {
          ...n,
          parentRackId: rackId,
          x: 240 + (idx % 3) * 220,
          y: 140 + Math.floor(idx / 3) * 180,
        };
      }
      return { ...n, parentRackId: rackId };
    });
    setNodes(nextNodes);
    persistTopology(nextNodes, links, true);
    showToast(rackId ? 'Equipo movido dentro del rack.' : 'Equipo devuelto al plano general.');
  };

  const handleDeleteNode = (nodeId: string) => {
    const target = nodes.find((n) => n.id === nodeId);
    const wasRack = target ? isRackNode(target) : false;
    const nextNodes = nodes
      .filter((n) => n.id !== nodeId)
      .map((n) => (wasRack && n.parentRackId === nodeId ? { ...n, parentRackId: undefined } : n));
    const nextLinks = links.filter(
      (l) => l.sourceNodeId !== nodeId && l.targetNodeId !== nodeId
    );
    setNodes(nextNodes);
    setLinks(nextLinks);
    if (activeRackId === nodeId) setActiveRackId(null);
    persistTopology(nextNodes, nextLinks, true);
    setSelectedNodeId(null);
    showToast(
      wasRack
        ? 'Rack eliminado; sus equipos volvieron al plano general.'
        : 'Nodo eliminado.'
    );
  };

  const handleDeleteLink = (linkId: string) => {
    const nextLinks = links.filter((l) => l.id !== linkId);
    setLinks(nextLinks);
    persistTopology(nodes, nextLinks, true);
    setSelectedLinkId(null);
    showToast('Conexión eliminada.');
  };

  // FASE 1: botón "Ordenar" abre el modal; la ejecución ocurre al confirmar.
  const handleAutoLayout = () => {
    setIsOrderingOpen(true);
  };

  const handleConfirmOrder = () => {
    setIsOrderingOpen(false);
    // FASE 2: layout Top-Down con cero superposición solo sobre la vista activa (plano general o rack).
    const positionMap = computeTopDownLayout(visibleNodes, visibleLinks);
    const nextNodes = nodes.map((n) => {
      const pos = positionMap[n.id];
      return pos ? { ...n, x: pos.x, y: pos.y } : n;
    });
    setNodes(nextNodes);
    persistTopology(nextNodes, links, true);
    sceneRef.current?.resetCamera();
    showToast(
      activeRack
        ? `Mini topología de ${activeRack.label} reorganizada.`
        : 'Topología reorganizada jerárquicamente.'
    );
  };

  const handleCancelOrder = () => setIsOrderingOpen(false);

  const handleToggleConfigMode = useCallback(() => {
    setIsConfigMode((prev) => {
      const next = !prev;
      if (next && !hasUnsavedChanges) {
        configSnapshotRef.current = JSON.parse(JSON.stringify({ nodes, links }));
      }
      return next;
    });
  }, [hasUnsavedChanges, links, nodes]);

  // Guardado explícito inmediato cancelando cualquier debounce pendiente
  const handleSaveExplicit = async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    saveLocalSiteTopology(site.id, nodes, links);
    const res = await saveSiteTopologyRemote(site.id, nodes, links);
    configSnapshotRef.current = JSON.parse(JSON.stringify({ nodes, links }));
    setHasUnsavedChanges(false);
    showToast(
      res.persisted
        ? `Modificaciones de ${site.id} guardadas en servidor.`
        : `Modificaciones de ${site.id} guardadas localmente.`
    );
  };

  // Cancela las modificaciones realizadas en Modo Configuración y restaura el último estado guardado
  const handleCancelChanges = () => {
    const snapshot = configSnapshotRef.current;
    if (snapshot) {
      setNodes(mergeLiveDeviceStatusIntoNodes(snapshot.nodes, allSiteDevices));
      setLinks(snapshot.links);
    }
    setSelectedNodeId(null);
    setSelectedLinkId(null);
    setHasUnsavedChanges(false);
    setIsConfigMode(false);
    showToast('Modificaciones canceladas. Se restauró la última versión guardada.');
  };

  // FASE 1: botón "Reset" abre el modal crítico; el borrado ocurre al confirmar.
  const handleRequestReset = () => {
    setIsResettingOpen(true);
  };

  const handleConfirmReset = async () => {
    setIsResettingOpen(false);
    clearLocalSiteTopology(site.id);
    await resetSiteTopologyRemote(site.id);
    const fresh = buildInitialSiteTopology(site.id, allSiteDevices);
    const merged = mergeLiveDeviceStatusIntoNodes(fresh.nodes, allSiteDevices);
    setNodes(merged);
    setLinks(fresh.links);
    setActiveRackId(null);
    setSelectedNodeId(null);
    setSelectedLinkId(null);
    configSnapshotRef.current = JSON.parse(JSON.stringify({ nodes: merged, links: fresh.links }));
    setHasUnsavedChanges(false);
    sceneRef.current?.resetCamera();
    showToast(`Topología de ${site.id} restablecida.`);
  };

  const handleCancelReset = () => setIsResettingOpen(false);

  const filteredSiteDevices = useMemo(() => {
    const q = hostSearch.trim().toLowerCase();
    return allSiteDevices.filter(
      (d) =>
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.ip.toLowerCase().includes(q) ||
        d.type.toLowerCase().includes(q)
    );
  }, [allSiteDevices, hostSearch]);

  const hoveredNode = useMemo(
    () => nodes.find((n) => n.id === hoveredNodeId) ?? null,
    [nodes, hoveredNodeId]
  );
  const hoveredLink = useMemo(
    () => links.find((l) => l.id === hoveredLinkId) ?? null,
    [links, hoveredLinkId]
  );

  // Métricas del tooltip de nodo (ítems configurados por el usuario o resumen multinodo si es Rack)
  const hoveredNodeMetrics = useMemo(() => {
    if (!hoveredNode || isRackNode(hoveredNode)) return [];
    const items = hoveredNode.hoverItems ?? [];
    return items.map((hi) => {
      const live = liveItemsMap[hi.itemid];
      const fmt = live
        ? formatZabbixReadingValue(live.value, live.units || hi.units || '')
        : { formatted: '…', isError: true };
      return {
        key: hi.itemid,
        label: hi.name,
        value: fmt.formatted,
        isError: fmt.isError || (live ? (live.state === 1 || (live.error ?? '') !== '') : false),
      };
    });
  }, [hoveredNode, liveItemsMap]);

  const hoveredRackSummary = useMemo(() => {
    if (!hoveredNode || !isRackNode(hoveredNode)) return null;
    const children = rackChildrenMap.get(hoveredNode.id) ?? [];
    const childIds = new Set(children.map((c) => c.id));
    const internalLinksCount = links.filter(
      (l) => childIds.has(l.sourceNodeId) && childIds.has(l.targetNodeId)
    ).length;
    const rows = children.map((child) => {
      const tone = nodeHealthMap[child.id]?.tone ?? 'neutral';
      const firstItem = child.hoverItems?.[0];
      const live = firstItem ? liveItemsMap[firstItem.itemid] : undefined;
      const fmt = firstItem && live
        ? formatZabbixReadingValue(live.value, live.units || firstItem.units || '')
        : null;
      return {
        id: child.id,
        label: deriveShortLabel(child),
        tone,
        summaryValue: fmt ? fmt.formatted : child.ip,
        isError: fmt
          ? fmt.isError || (live ? (live.state === 1 || (live.error ?? '') !== '') : false)
          : tone === 'crit',
      };
    });
    return {
      childrenCount: children.length,
      internalLinksCount,
      rows,
    };
  }, [hoveredNode, rackChildrenMap, links, nodeHealthMap, liveItemsMap]);

  const connectStartScreen =
    connectingFromId != null ? latestNodeScreensRef.current[connectingFromId] : undefined;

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

  return (
    <div className="relative flex flex-col theme-app-shell overflow-hidden h-[calc(100vh-9.5rem)] min-h-[540px]">
      {/* 1. BARRA SUPERIOR (Volver + título + refresco + Modo Configuración) */}
      <header className="z-30 w-full theme-topbar px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={activeRack ? exitRack : onBackToSite}
            className="p-2 rounded-[var(--radius-button)] theme-btn theme-text-secondary hover:text-[var(--accent-primary)] transition-colors"
            title={activeRack ? 'Volver al plano general' : 'Volver a la vista del sitio'}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-sm font-bold theme-text-primary font-display flex items-center gap-2">
              <Network className="w-4 h-4 theme-text-accent" />
              {activeRack ? `Rack: ${activeRack.label}` : 'Topología de Red'}
            </h2>
            <p className="text-[10px] theme-text-muted">
              {activeRack
                ? `${site.name} · Mini topología interna (${visibleNodes.length} equipos · ${visibleLinks.length} enlaces)`
                : `${site.name} · ${nodes.length} nodos (${rackNodes.length} racks) · ${links.length} enlaces`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTreePanel((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-button)] text-xs font-semibold border transition-all ${
              showTreePanel ? 'theme-pill-accent theme-text-primary' : 'theme-btn theme-text-secondary'
            }`}
            title="Vista en árbol de nodos y racks"
          >
            <ListTree className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Árbol</span>
          </button>
          <button
            onClick={() => void refreshTrackedItems(true)}
            disabled={isRefreshingItems}
            className="p-2 rounded-[var(--radius-button)] border theme-btn theme-text-accent disabled:opacity-50"
            title="Actualizar lecturas Zabbix ahora"
            aria-label="Actualizar lecturas Zabbix ahora"
          >
            <RotateCwClockIcon className={`w-4 h-4 ${isRefreshingItems ? 'animate-spin' : ''}`} />
          </button>

          <select
            value={pollInterval}
            onChange={(e) => setPollInterval(e.target.value as PollIntervalOption)}
            className="theme-input px-2 py-1.5 text-xs font-mono text-center cursor-pointer"
            title="Auto-refresco de lecturas Zabbix"
            aria-label="Intervalo de auto-refresco de lecturas Zabbix"
          >
            <option value="1m">1m</option>
            <option value="5m">5m</option>
            <option value="10m">10m</option>
            <option value="Off">off</option>
          </select>

          {canEdit && (
            <button
              onClick={handleToggleConfigMode}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-button)] text-xs font-semibold border transition-all ${
                isConfigMode
                  ? 'theme-btn-accent'
                  : 'theme-btn theme-text-accent'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>{isConfigMode ? 'Modo Config: ON' : 'Modo Configuración'}</span>
            </button>
          )}
        </div>
      </header>

      {/* 2. FILA DE 4 KPI CARDS */}
      <div className="z-20 px-4 pt-3 pb-2 grid grid-cols-2 lg:grid-cols-4 gap-3 bg-gradient-to-b from-[var(--bg-app)] to-transparent pointer-events-none">
        <div className="pointer-events-auto theme-card px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] flex items-center justify-center text-[var(--status-ok-text)] shrink-0">
              <CheckCircle2 className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase theme-text-muted">Salud General</div>
              <div className="text-lg font-bold theme-text-primary leading-tight">
                {visibleNodes.filter((n) => nodeHealthMap[n.id]?.tone === 'ok').length}/{visibleNodes.length}
              </div>
            </div>
          </div>
        </div>

        <div className="pointer-events-auto theme-card px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[var(--radius-button)] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center theme-text-accent shrink-0">
              <Monitor className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase theme-text-muted">Dispositivos</div>
              <div className="text-lg font-bold theme-text-primary leading-tight">{visibleNodes.length}</div>
            </div>
          </div>
          <span className="text-[10px] theme-text-muted">{activeRack ? 'en rack' : 'en mapa'}</span>
        </div>

        <div className="pointer-events-auto theme-card px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[var(--radius-button)] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center theme-text-accent shrink-0">
              <ArrowRightLeft className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase theme-text-muted">Tráfico Actual</div>
              <div className="text-lg font-bold theme-text-primary leading-tight">
                {(() => {
                  let total = 0;
                  for (const link of visibleLinks) {
                    const ev = linkEvalMap[link.id];
                    if (ev?.bpsEquivalent) total += ev.bpsEquivalent;
                  }
                  if (total >= 1_000_000_000) return `${(total / 1_000_000_000).toFixed(1)} Gbps`;
                  if (total >= 1_000_000) return `${(total / 1_000_000).toFixed(0)} Mbps`;
                  return `${Math.round(total / 1_000)} Kbps`;
                })()}
              </div>
            </div>
          </div>
        </div>

        <div className="pointer-events-auto theme-card px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[var(--radius-button)] bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] flex items-center justify-center text-[var(--status-warn-text)] shrink-0">
              <AlertTriangle className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase theme-text-muted">Alertas</div>
              <div className="text-lg font-bold theme-text-primary leading-tight">
                {visibleNodes.filter((n) => {
                  const t = nodeHealthMap[n.id]?.tone;
                  return t === 'warn' || t === 'crit';
                }).length}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. ESCENA ISOMÉTRICA 2.5D */}
      <div ref={sceneSurfaceRef} className="relative flex-1 min-h-0">
        {activeRack && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full theme-card-elevated ring-1 ring-[var(--accent-border)] shadow-xl text-xs">
            <button
              type="button"
              onClick={exitRack}
              className="flex items-center gap-1 font-semibold theme-text-accent hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Plano general
            </button>
            <span className="theme-text-muted">/</span>
            <span className="font-bold theme-text-primary flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 theme-text-accent" />
              {activeRack.label}
            </span>
            <span className="text-[10px] font-mono theme-text-muted">
              ({visibleNodes.length} hosts · {visibleLinks.length} enlaces)
            </span>
          </div>
        )}

        <TopologyIsometricScene
          ref={sceneRef}
          nodes={visibleNodes}
          links={visibleLinks}
          linkEvalMap={linkEvalMap}
          nodeHealthMap={nodeHealthMap}
          isConfigMode={isConfigMode}
          selectedNodeId={selectedNodeId}
          selectedLinkId={selectedLinkId}
          hoveredNodeId={hoveredNodeId}
          hoveredLinkId={hoveredLinkId}
          connectTargetNodeId={connectTargetId}
          isConnectingArrow={Boolean(connectingFromId)}
          onHoverNode={setHoveredNodeId}
          onHoverLink={setHoveredLinkId}
          onSelectNode={(id) => {
            setSelectedNodeId(id);
            setShowNodeItemPicker(false);
          }}
          onSelectLink={setSelectedLinkId}
          onOpenRack={openRack}
          onMoveNode={handleMoveNode}
          onMoveEnd={flushPendingMove}
          onNodeDragFrame={handleNodeDragFrame}
          onZoomPercentChange={setZoomPercent}
          onProjectPositions={handleProjectPositions}
        />

        {/* Píldoras de etiquetas de cada nodo + flechita inferior en Modo Configuración */}
        <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
          <TopologyLabelLayer
            items={labelItems}
            isConfigMode={isConfigMode}
            connectingFromId={connectingFromId}
            overlayRefs={nodeOverlayRefs}
            onHoverNode={handleLabelHover}
            onHoverNodeEnd={handleLabelHoverEnd}
            onSelectNode={handleLabelSelect}
            onOpenRack={openRack}
            onConnectStart={handleConnectStart}
          />

          {/* Línea SVG en vivo mientras arrastrás desde la flechita inferior */}
          {connectingFromId && connectStartScreen && connectCursor && (
            <svg className="absolute inset-0 w-full h-full pointer-events-none z-20 text-[var(--accent-primary)]">
              <defs>
                <filter id="connect-glow">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <line
                ref={connectLineRef}
                x1={connectStartScreen.x}
                y1={connectStartScreen.y + 36}
                x2={connectCursor.x}
                y2={connectCursor.y}
                stroke="currentColor"
                strokeWidth={3}
                strokeDasharray="6 4"
                filter="url(#connect-glow)"
              />
              <circle
                ref={connectDotRef}
                cx={connectCursor.x}
                cy={connectCursor.y}
                r={connectTargetId ? 9 : 5}
                fill="currentColor"
              />
            </svg>
          )}

          {/* Tooltip Hover de Nodo (simple o resumen multinodo si es Rack) */}
          {hoveredNode && !connectingFromId && (
            <div
              ref={nodeTooltipRef}
              style={{ left: 0, top: 0 }}
              className="absolute z-30 w-72 theme-card-elevated ring-1 ring-[var(--accent-border)] p-3 shadow-2xl pointer-events-none transition-opacity duration-100"
            >
              <div className="flex items-center justify-between gap-2 pb-1.5 theme-divider-b">
                <div className="min-w-0">
                  <div className="text-xs font-bold theme-text-primary truncate flex items-center gap-1.5">
                    {isRackNode(hoveredNode) && (
                      <Layers className="w-3.5 h-3.5 theme-text-accent shrink-0" />
                    )}
                    <span className="truncate">{hoveredNode.label}</span>
                  </div>
                  <div className="text-[10px] font-mono theme-text-muted truncate">
                    {hoveredRackSummary
                      ? `${hoveredRackSummary.childrenCount} equipos · ${hoveredRackSummary.internalLinksCount} enlaces internos`
                      : hoveredNode.sublabel}
                  </div>
                </div>
                <StatusBadge status={hoveredNode.status} size="sm" />
              </div>

              {hoveredRackSummary ? (
                <>
                  <div className="mt-2 space-y-1">
                    {hoveredRackSummary.childrenCount === 0 ? (
                      <div className="text-[10px] font-mono theme-text-muted py-1">
                        Rack vacío. Doble clic para agregar hosts.
                      </div>
                    ) : (
                      hoveredRackSummary.rows.slice(0, 6).map((row) => (
                        <div
                          key={row.id}
                          className="flex items-center justify-between gap-2 text-[11px] font-mono"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                row.tone === 'crit'
                                  ? 'bg-[var(--status-crit-text)]'
                                  : row.tone === 'warn'
                                  ? 'bg-[var(--status-warn-text)]'
                                  : row.tone === 'ok'
                                  ? 'bg-[var(--status-ok-text)]'
                                  : 'bg-[var(--status-unknown-text)]'
                              }`}
                            />
                            <span className="theme-text-secondary truncate">{row.label}</span>
                          </span>
                          <span
                            className={`shrink-0 font-semibold ${
                              row.isError ? 'text-[var(--status-crit-text)]' : 'theme-text-accent'
                            }`}
                          >
                            {row.summaryValue}
                          </span>
                        </div>
                      ))
                    )}
                    {hoveredRackSummary.childrenCount > 6 && (
                      <div className="text-[10px] font-mono theme-text-muted pt-0.5">
                        +{hoveredRackSummary.childrenCount - 6} equipos más…
                      </div>
                    )}
                  </div>
                  <div className="mt-2 pt-1.5 theme-divider-t text-[9px] font-mono theme-text-accent">
                    Doble clic para abrir la mini topología del rack
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-2 space-y-1">
                    {hoveredNodeMetrics.map((m) => (
                      <div
                        key={m.key}
                        className="flex items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <span className="theme-text-muted truncate">{m.label}</span>
                        <span
                          className={`shrink-0 font-semibold ${
                            m.isError ? 'text-[var(--status-crit-text)]' : 'theme-text-accent'
                          }`}
                        >
                          {m.value}
                        </span>
                      </div>
                    ))}
                  </div>
                  {(!hoveredNode.hoverItems || hoveredNode.hoverItems.length === 0) && (
                    <div className="mt-2 pt-1.5 theme-divider-t text-[9px] font-mono theme-text-muted">
                      Clic para elegir qué ítems ver aquí
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Tooltip Hover de Conexión */}
          {hoveredLink && !connectingFromId && (
            <div
              ref={linkTooltipRef}
              style={{ left: 0, top: 0 }}
              className="absolute z-30 min-w-[210px] max-w-[280px] theme-card-elevated ring-1 ring-[var(--accent-border)] px-3 py-2 shadow-2xl pointer-events-none"
            >
              <div className="text-[11px] font-bold theme-text-primary flex items-center gap-1.5">
                <ArrowRightLeft className="w-3 h-3 theme-text-accent" />
                {hoveredLink.speed} · {hoveredLink.sourcePort} → {hoveredLink.targetPort}
              </div>
              {(() => {
                const ev = linkEvalMap[hoveredLink.id];
                if (!ev) return null;
                return (
                  <div className="mt-1 flex items-center justify-between gap-3 text-[11px] font-mono">
                    <span className={`truncate ${
                      ev.visualState === 'error'
                        ? 'text-[var(--status-crit-text)]'
                        : 'theme-text-secondary'
                    }`}>
                      {ev.itemName ?? 'Tráfico del enlace'}
                    </span>
                    <span className={`shrink-0 font-semibold ${
                      ev.visualState === 'error'
                        ? 'text-[var(--status-crit-text)]'
                        : 'theme-text-accent'
                    }`}>
                      {ev.displayValue}
                    </span>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* CONTROLES FLOTANTES: zoom y encaje */}
        <div
          className={`absolute top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-1 rounded-xl theme-card-elevated p-1.5 shadow-lg backdrop-blur-sm opacity-50 hover:opacity-100 focus-within:opacity-100 transition-all duration-200 ${
            hasDetailsPanel
              ? 'right-3 sm:right-[21.5rem] max-sm:hidden'
              : 'right-3'
          }`}
        >
          <button
            type="button"
            onClick={() => sceneRef.current?.zoomIn()}
            className="p-1.5 rounded-[var(--radius-button)] theme-text-secondary hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--accent-primary)] transition-colors"
            title="Acercar"
            aria-label="Acercar"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <div className="text-[9px] font-mono theme-text-muted leading-none">
            {zoomPercent}%
          </div>

          <button
            type="button"
            onClick={() => sceneRef.current?.zoomOut()}
            className="p-1.5 rounded-[var(--radius-button)] theme-text-secondary hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--accent-primary)] transition-colors"
            title="Alejar"
            aria-label="Alejar"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <div className="w-full h-px bg-[var(--border-color)]" />

          <button
            type="button"
            onClick={() => sceneRef.current?.resetCamera()}
            className="p-1.5 rounded-[var(--radius-button)] theme-text-secondary hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--accent-primary)] transition-colors"
            title="Ajustar a pantalla"
            aria-label="Ajustar a pantalla"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>

        {/* PANEL IZQUIERDO: MODO CONFIGURACIÓN */}
        {isConfigMode && (
          <aside className="absolute top-3 left-3 bottom-3 z-30 w-80 max-w-[calc(100vw-24px)] theme-card-elevated flex flex-col overflow-hidden">
            <div className="p-3.5 theme-divider-b flex items-center justify-between">
              <div>
                <div className="text-xs font-bold theme-text-accent flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" />
                  Modo Configuración 2.5D
                </div>
                <p className="text-[10px] theme-text-muted mt-0.5 leading-snug">
                  Arrastrá nodos para moverlos. Arrastrá la flecha de abajo hacia otro nodo para conectarlos.
                </p>
              </div>
              <button
                onClick={() => setIsConfigMode(false)}
                className="p-1 rounded-[var(--radius-button)] theme-text-muted hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Acciones: Ordenar / Reset — con modales de confirmación */}
            <div className="p-2.5 theme-divider-b grid grid-cols-2 gap-1.5">
              <button
                onClick={handleAutoLayout}
                className="theme-btn px-2 py-1.5 text-[11px] font-medium flex items-center justify-center gap-1"
                title="Reorganizar jerarquía"
              >
                <Sparkles className="w-3 h-3 theme-text-accent" />
                Ordenar
              </button>
              <button
                onClick={handleRequestReset}
                className="theme-btn px-2 py-1.5 text-[11px] flex items-center justify-center gap-1 hover:text-[var(--status-crit-text)] hover:border-[var(--status-crit-border)]"
                title="Restablecer topología automática"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>

            {/* Tabs Agregar Nodos */}
            <div className="px-3 pt-2.5 flex gap-1.5">
              <button
                onClick={() => setConfigTab('hosts')}
                className={`flex-1 py-1.5 rounded-[var(--radius-button)] text-[11px] font-semibold border transition-colors ${
                  configTab === 'hosts'
                    ? 'theme-pill-accent theme-text-primary'
                    : 'theme-btn'
                }`}
              >
                Equipos Zabbix ({allSiteDevices.length})
              </button>
              <button
                onClick={() => setConfigTab('presets')}
                className={`flex-1 py-1.5 rounded-[var(--radius-button)] text-[11px] font-semibold border transition-colors ${
                  configTab === 'presets'
                    ? 'theme-pill-accent theme-text-primary'
                    : 'theme-btn'
                }`}
              >
                Nodos Lógicos
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {configTab === 'hosts' ? (
                <>
                  <input
                    type="text"
                    value={hostSearch}
                    onChange={(e) => setHostSearch(e.target.value)}
                    placeholder="Buscar equipo por nombre o IP..."
                    className="theme-input w-full px-2.5 py-1.5 text-xs"
                  />
                  {filteredSiteDevices.length === 0 ? (
                    <div className="text-xs theme-text-muted text-center py-6 font-mono">
                      Sin equipos que coincidan.
                    </div>
                  ) : (
                    <ConfigDeviceList
                      devices={filteredSiteDevices}
                      addedIds={alreadyAddedDeviceIds}
                      onAdd={handleAddDeviceNode}
                    />
                  )}
                </>
              ) : (
                <>
                  {activeRack && (
                    <div className="px-2.5 py-1.5 rounded-[var(--radius-button)] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[10px] theme-text-accent font-mono">
                      Modo rack activo: los equipos que agregues irán dentro de {activeRack.label}.
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={customLabel}
                      onChange={(e) => setCustomLabel(e.target.value)}
                      placeholder="Nombre (opcional)"
                      className="theme-input px-2 py-1 text-[11px]"
                    />
                    <input
                      type="text"
                      value={customIp}
                      onChange={(e) => setCustomIp(e.target.value)}
                      placeholder="IP (opcional)"
                      className="theme-input px-2 py-1 text-[11px] font-mono"
                    />
                  </div>
                  {LOGICAL_NODE_PRESETS.filter((p) => !(activeRack && p.kind === 'rack')).map((preset) => (
                    <button
                      key={preset.label}
                      onClick={() => handleAddPresetNode(preset)}
                      className={`w-full px-2.5 py-2 rounded-[var(--radius-button)] border text-left hover:border-[var(--accent-primary)] transition-all ${
                        preset.kind === 'rack'
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                          : 'theme-btn'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <DeviceIcon type={preset.type} className="w-4 h-4 theme-text-accent shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold theme-text-primary truncate">
                            {preset.label}
                          </div>
                          <div className="text-[9px] font-mono theme-text-muted truncate">
                            {preset.sublabel} · {preset.ip}
                          </div>
                        </div>
                        <Plus className="w-3.5 h-3.5 theme-text-accent ml-auto shrink-0" />
                      </div>
                    </button>
                  ))}
                </>
              )}
            </div>

            {/* Footer fijo: Guardar / Cancelar modificaciones */}
            <div className="p-2.5 theme-divider-t bg-[var(--bg-surface-subtle)] space-y-1.5">
              {hasUnsavedChanges && (
                <div className="text-[10px] font-mono text-amber-300/90 text-center">
                  Tenés cambios sin guardar
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleSaveExplicit()}
                  className="px-2.5 py-2 rounded-[var(--radius-button)] text-[11px] font-semibold flex items-center justify-center gap-1.5 bg-emerald-500/20 border border-emerald-400/65 text-emerald-300 backdrop-blur-md shadow-[0_0_16px_rgba(16,185,129,0.28)] hover:bg-emerald-500/30 hover:border-emerald-300/90 hover:shadow-[0_0_22px_rgba(16,185,129,0.48)] transition-all"
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  <span>Guardar modificaciones</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelChanges}
                  className="px-2.5 py-2 rounded-[var(--radius-button)] text-[11px] font-semibold flex items-center justify-center gap-1.5 bg-rose-500/20 border border-rose-400/65 text-rose-300 backdrop-blur-md shadow-[0_0_16px_rgba(244,63,94,0.28)] hover:bg-rose-500/30 hover:border-rose-300/90 hover:shadow-[0_0_22px_rgba(244,63,94,0.48)] transition-all"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  <span>Cancelar modificaciones</span>
                </button>
              </div>
            </div>
          </aside>
        )}

        {/* PANEL FLOTANTE: ÁRBOL ESTRUCTURADO DE NODOS Y RACKS */}
        {showTreePanel && !isConfigMode && (
          <aside className="absolute top-3 left-3 bottom-3 z-30 w-72 max-w-[calc(100vw-24px)] theme-card-elevated flex flex-col overflow-hidden">
            <div className="p-3 theme-divider-b flex items-center justify-between">
              <div className="text-xs font-bold theme-text-primary flex items-center gap-1.5">
                <ListTree className="w-4 h-4 theme-text-accent" />
                Árbol de Topología
              </div>
              <button
                type="button"
                onClick={() => setShowTreePanel(false)}
                className="p-1 rounded-[var(--radius-button)] theme-text-muted hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
              {nodes
                .filter((n) => !n.parentRackId)
                .map((node) => {
                  const rack = isRackNode(node);
                  const children = rack ? rackChildrenMap.get(node.id) ?? [] : [];
                  const expanded = expandedRackIds[node.id] ?? true;
                  const tone = nodeHealthMap[node.id]?.tone ?? 'neutral';
                  return (
                    <div key={node.id} className="space-y-0.5">
                      <div
                        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-[var(--radius-button)] text-xs cursor-pointer transition-colors ${
                          selectedNodeId === node.id || activeRackId === node.id
                            ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)]'
                            : 'hover:bg-[var(--bg-surface-subtle)]'
                        }`}
                      >
                        {rack ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRackIds((prev) => ({ ...prev, [node.id]: !expanded }))
                            }
                            className="p-0.5 theme-text-muted hover:text-[var(--text-primary)]"
                          >
                            {expanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : (
                          <span className="w-4 shrink-0" />
                        )}
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            tone === 'crit'
                              ? 'bg-[var(--status-crit-text)]'
                              : tone === 'warn'
                              ? 'bg-[var(--status-warn-text)]'
                              : tone === 'ok'
                              ? 'bg-[var(--status-ok-text)]'
                              : 'bg-[var(--status-unknown-text)]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (rack) {
                              openRack(node.id);
                            } else {
                              if (activeRackId) setActiveRackId(null);
                              setSelectedNodeId(node.id);
                              setSelectedLinkId(null);
                            }
                          }}
                          className="flex-1 text-left truncate font-medium theme-text-primary"
                        >
                          {deriveShortLabel(node)}
                        </button>
                        {rack && (
                          <span className="text-[10px] font-mono theme-text-accent shrink-0">
                            {children.length}
                          </span>
                        )}
                      </div>
                      {rack && expanded && children.length > 0 && (
                        <div className="pl-6 space-y-0.5 border-l border-[var(--border-color)] ml-3.5">
                          {children.map((child) => {
                            const cTone = nodeHealthMap[child.id]?.tone ?? 'neutral';
                            return (
                              <button
                                key={child.id}
                                type="button"
                                onClick={() => {
                                  if (activeRackId !== node.id) setActiveRackId(node.id);
                                  setSelectedNodeId(child.id);
                                  setSelectedLinkId(null);
                                }}
                                className={`w-full flex items-center gap-1.5 px-2 py-1 rounded-[var(--radius-button)] text-[11px] text-left transition-colors ${
                                  selectedNodeId === child.id
                                    ? 'bg-[var(--accent-soft)] theme-text-primary'
                                    : 'theme-text-secondary hover:bg-[var(--bg-surface-subtle)]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    cTone === 'crit'
                                      ? 'bg-[var(--status-crit-text)]'
                                      : cTone === 'warn'
                                      ? 'bg-[var(--status-warn-text)]'
                                      : cTone === 'ok'
                                      ? 'bg-[var(--status-ok-text)]'
                                      : 'bg-[var(--status-unknown-text)]'
                                  }`}
                                />
                                <span className="truncate flex-1">{deriveShortLabel(child)}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </aside>
        )}

        {/* PANEL DERECHO: DETALLES DEL NODO / CONEXIÓN + SELECTOR DE ÍTEMS */}
        {(selectedNode || selectedLink) && (
          <aside className="absolute top-3 right-3 bottom-3 z-30 w-80 max-w-[calc(100vw-24px)] theme-card-elevated flex flex-col overflow-hidden">
            {selectedNode && (
              <>
                <div className="p-3.5 theme-divider-b flex items-center justify-between">
                  <span className="text-xs font-bold theme-text-primary">Detalles del Nodo</span>
                  <button
                    onClick={() => setSelectedNodeId(null)}
                    className="p-1 rounded-[var(--radius-button)] theme-text-muted hover:text-[var(--text-primary)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
                  {/* Cabecera del nodo */}
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-[var(--radius-card)] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center theme-text-accent shrink-0">
                      <DeviceIcon type={selectedNode.type} className="w-6 h-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold theme-text-primary truncate">
                        {selectedNode.label}
                      </h3>
                      <div className="flex items-center gap-2 mt-0.5">
                        <StatusBadge status={selectedNode.status} size="sm" />
                      </div>
                    </div>
                  </div>

                  {/* Metadata técnica o bloque multinodo si es Rack */}
                  {isRackNode(selectedNode) ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openRack(selectedNode.id)}
                        className="w-full py-2 theme-btn-accent font-bold text-xs flex items-center justify-center gap-1.5"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Entrar al rack (mini topología)</span>
                      </button>

                      <div className="theme-surface-subtle p-2.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-mono uppercase tracking-wider theme-text-secondary font-semibold">
                            Equipos en este Rack ({(rackChildrenMap.get(selectedNode.id) ?? []).length})
                          </span>
                        </div>

                        {(rackChildrenMap.get(selectedNode.id) ?? []).length === 0 ? (
                          <div className="text-[11px] font-mono theme-text-muted py-1">
                            Sin equipos todavía. Entrá al rack en Modo Config o mové uno abajo.
                          </div>
                        ) : (
                          <div className="space-y-1 max-h-48 overflow-y-auto">
                            {(rackChildrenMap.get(selectedNode.id) ?? []).map((child) => {
                              const cTone = nodeHealthMap[child.id]?.tone ?? 'neutral';
                              return (
                                <div
                                  key={child.id}
                                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[var(--radius-button)] bg-[var(--bg-surface)] border border-[var(--border-color)] text-[11px]"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveRackId(selectedNode.id);
                                      setSelectedNodeId(child.id);
                                    }}
                                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                                  >
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 ${
                                        cTone === 'crit'
                                          ? 'bg-[var(--status-crit-text)]'
                                          : cTone === 'warn'
                                          ? 'bg-[var(--status-warn-text)]'
                                          : cTone === 'ok'
                                          ? 'bg-[var(--status-ok-text)]'
                                          : 'bg-[var(--status-unknown-text)]'
                                      }`}
                                    />
                                    <span className="truncate font-medium theme-text-primary">
                                      {child.label}
                                    </span>
                                  </button>
                                  <span className="text-[10px] font-mono theme-text-muted shrink-0">
                                    {child.ip}
                                  </span>
                                  {isConfigMode && (
                                    <button
                                      type="button"
                                      onClick={() => handleAssignNodeToRack(child.id, undefined)}
                                      title="Sacar del rack (volver al plano general)"
                                      className="p-0.5 theme-text-muted hover:text-[var(--status-crit-text)]"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {isConfigMode && (
                          <div className="pt-1.5 theme-divider-t space-y-1.5">
                            <div className="text-[10px] font-mono theme-text-muted">
                              Agregar o mover equipo a este rack:
                            </div>
                            <div className="flex gap-1.5">
                              <select
                                value={rackAssignChoice}
                                onChange={(e) => setRackAssignChoice(e.target.value)}
                                className="theme-input flex-1 min-w-0 px-2 py-1 text-[11px]"
                              >
                                <option value="">Elegir equipo…</option>
                                {nodes
                                  .filter((n) => !isRackNode(n) && n.parentRackId !== selectedNode.id)
                                  .map((n) => (
                                    <option key={n.id} value={`node:${n.id}`}>
                                      [Plano] {n.label}
                                    </option>
                                  ))}
                                {allSiteDevices
                                  .filter((d) => !alreadyAddedDeviceIds.has(d.id))
                                  .map((d) => (
                                    <option key={d.id} value={`dev:${d.id}`}>
                                      [Zabbix] {d.name} ({d.ip})
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                disabled={!rackAssignChoice}
                                onClick={() => {
                                  if (rackAssignChoice.startsWith('node:')) {
                                    handleAssignNodeToRack(
                                      rackAssignChoice.slice(5),
                                      selectedNode.id
                                    );
                                  } else if (rackAssignChoice.startsWith('dev:')) {
                                    const dev = allSiteDevices.find(
                                      (d) => d.id === rackAssignChoice.slice(4)
                                    );
                                    if (dev) {
                                      const existingChildren =
                                        rackChildrenMap.get(selectedNode.id) ?? [];
                                      const idx = existingChildren.length;
                                      const newNode: TopologyNode = {
                                        id: `node-${dev.id}`,
                                        deviceId: dev.id,
                                        siteId: site.id,
                                        kind: 'host',
                                        parentRackId: selectedNode.id,
                                        label: dev.name,
                                        sublabel: dev.model || dev.type.toUpperCase(),
                                        modelName: dev.model,
                                        type: dev.type,
                                        role: inferRoleFromDevice(dev),
                                        x: 240 + (idx % 3) * 220,
                                        y: 140 + Math.floor(idx / 3) * 180,
                                        status: dev.status,
                                        ip: dev.ip || 'Sin IP',
                                        portsTotal:
                                          dev.telemetry.portsTotal ?? dev.telemetry.totalPorts,
                                        portsActive:
                                          dev.telemetry.portsActive ??
                                          dev.telemetry.activePortsCount,
                                      };
                                      const nextNodes = [...nodes, newNode];
                                      setNodes(nextNodes);
                                      persistTopology(nextNodes, links, true);
                                      showToast(
                                        `${dev.name} agregado dentro de ${selectedNode.label}.`
                                      );
                                    }
                                  }
                                  setRackAssignChoice('');
                                }}
                                className="px-2.5 py-1 rounded-[var(--radius-button)] theme-btn-accent text-[11px] font-semibold disabled:opacity-40"
                              >
                                Sumar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="theme-surface-subtle p-2.5 space-y-1.5 text-xs font-mono">
                        <div className="flex justify-between gap-2">
                          <span className="theme-text-muted">IP:</span>
                          <span className="theme-text-primary">{selectedNode.ip}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="theme-text-muted">Modelo:</span>
                          <span className="theme-text-secondary truncate max-w-[165px]">
                            {selectedNode.modelName || selectedNode.sublabel}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="theme-text-muted">Uptime:</span>
                          <span className="theme-text-secondary">
                            {selectedNode.uptimeText ||
                              (selectedDevice?.telemetry.uptimeDays !== undefined
                                ? `${selectedDevice.telemetry.uptimeDays}d`
                                : 'N/D')}
                          </span>
                        </div>
                        {selectedNode.portsTotal && (
                          <div className="flex justify-between gap-2">
                            <span className="theme-text-muted">Puertos:</span>
                            <span className="theme-text-accent">
                              {selectedNode.portsActive ?? 0}/{selectedNode.portsTotal} UP
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Mini gráfico de área en vivo */}
                      <div className="theme-surface-subtle p-2.5">
                        <div className="text-[10px] font-mono theme-text-muted mb-1.5 flex items-center justify-between">
                          <span>Actividad / Métrica</span>
                          <span className="theme-text-accent">Última hora</span>
                        </div>
                        <TrafficHistoryChart points={trafficHistoryPoints} />
                      </div>

                      {/* Ítems configurados para Hover */}
                      <div className="theme-surface-subtle p-2.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-mono uppercase tracking-wider theme-text-secondary font-semibold">
                            Ítems en Hover ({selectedNode.hoverItems?.length ?? 0})
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowNodeItemPicker((v) => !v)}
                            className="text-[11px] font-semibold theme-text-accent hover:text-[var(--accent-primary)]"
                          >
                            {showNodeItemPicker ? 'Ocultar selector' : 'Elegir ítems'}
                          </button>
                        </div>

                        {!showNodeItemPicker && (selectedNode.hoverItems?.length ?? 0) > 0 && (
                          <div className="space-y-1">
                            {selectedNode.hoverItems!.map((hi) => {
                              const live = liveItemsMap[hi.itemid];
                              const fmt = live
                                ? formatZabbixReadingValue(live.value, live.units || hi.units || '')
                                : { formatted: '…', isError: false };
                              return (
                                <div
                                  key={hi.itemid}
                                  className="flex items-center justify-between text-[11px] font-mono theme-surface-subtle px-2 py-1 rounded-[var(--radius-button)]"
                                >
                                  <span className="theme-text-secondary truncate">{hi.name}</span>
                                  <span className="theme-text-accent shrink-0 ml-2">{fmt.formatted}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {(showNodeItemPicker || isConfigMode) && (
                          <div className="pt-1 theme-divider-t">
                            <NodeHoverItemPicker
                              hostId={selectedNode.deviceId}
                              siteDevices={allSiteDevices}
                              selectedItems={selectedNode.hoverItems ?? []}
                              onChange={(nextItems) =>
                                handleUpdateNodeHoverItems(selectedNode.id, nextItems)
                              }
                              onSeedLiveItems={seedLiveItems}
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Sprite 2.5D manual */}
                  <div className="theme-surface-subtle p-2.5 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider theme-text-secondary font-semibold">
                      Sprite 2.5D
                    </div>
                    <select
                      value={selectedNode.spriteKey ?? ''}
                      onChange={(e) =>
                        handleUpdateNodeMeta(selectedNode.id, {
                          spriteKey: e.target.value || undefined,
                        })
                      }
                      className="theme-input w-full px-2 py-1 text-xs"
                    >
                      <option value="">
                        Automático ({resolveNodeSprite(selectedNode).label})
                      </option>
                      {TOPOLOGY_SPRITE_GROUPS.map((group) => (
                        <optgroup key={group.category} label={group.label}>
                          {group.items.map((sprite) => (
                            <option key={sprite.key} value={sprite.key}>
                              {sprite.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>

                  {/* Edición rápida en Modo Configuración */}
                  {isConfigMode && (
                    <div className="theme-surface-subtle p-2.5 space-y-2 ring-1 ring-[var(--accent-border)]">
                      <div className="text-[10px] font-mono uppercase theme-text-accent font-semibold">
                        Editar Nodo
                      </div>
                      <input
                        type="text"
                        value={selectedNode.label}
                        onChange={(e) =>
                          handleUpdateNodeMeta(selectedNode.id, { label: e.target.value })
                        }
                        className="theme-input w-full px-2 py-1 text-xs"
                        placeholder="Nombre del nodo"
                      />
                      <input
                        type="text"
                        value={selectedNode.shortLabel ?? ''}
                        onChange={(e) =>
                          handleUpdateNodeMeta(selectedNode.id, {
                            shortLabel: e.target.value || undefined,
                          })
                        }
                        className="theme-input w-full px-2 py-1 text-xs"
                        placeholder={`Etiqueta corta (auto: ${deriveShortLabel(selectedNode)})`}
                      />
                      <input
                        type="text"
                        value={selectedNode.ip}
                        onChange={(e) =>
                          handleUpdateNodeMeta(selectedNode.id, { ip: e.target.value })
                        }
                        className="theme-input w-full px-2 py-1 text-xs font-mono"
                        placeholder="IP"
                      />
                      {!isRackNode(selectedNode) && rackNodes.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[10px] font-mono theme-text-muted">
                            Ubicado en rack
                          </div>
                          <select
                            value={selectedNode.parentRackId ?? ''}
                            onChange={(e) =>
                              handleAssignNodeToRack(
                                selectedNode.id,
                                e.target.value || undefined
                              )
                            }
                            className="theme-input w-full px-2 py-1 text-xs"
                          >
                            <option value="">Ninguno (plano general)</option>
                            {rackNodes.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteNode(selectedNode.id)}
                        className="w-full py-1.5 rounded-[var(--radius-button)] bg-[var(--status-crit-bg)] border border-[var(--status-crit-border)] text-[var(--status-crit-text)] hover:brightness-110 text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Eliminar Nodo
                      </button>
                    </div>
                  )}

                  {selectedDevice && (
                    <button
                      onClick={() => onSelectDevice(selectedDevice)}
                      className="w-full py-2 theme-btn-accent font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <span>Ver Detalle Técnico Completo</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </>
            )}

            {selectedLink && (
              <>
                <div className="p-3.5 theme-divider-b flex items-center justify-between">
                  <span className="text-xs font-bold theme-text-primary flex items-center gap-1.5">
                    <LinkIcon className="w-3.5 h-3.5 theme-text-accent" />
                    Detalles de Conexión
                  </span>
                  <button
                    onClick={() => setSelectedLinkId(null)}
                    className="p-1 rounded-[var(--radius-button)] theme-text-muted hover:text-[var(--text-primary)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
                  <div className="theme-surface-subtle p-2.5 space-y-1.5 text-xs font-mono">
                    <div className="flex justify-between gap-2">
                      <span className="theme-text-muted">Velocidad:</span>
                      <span className="theme-text-primary">{selectedLink.speed}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="theme-text-muted">VLAN:</span>
                      <span className="theme-text-primary">{selectedLink.vlan}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="theme-text-muted">Descubrimiento:</span>
                      <span className="theme-text-primary">{selectedLink.discoveryProtocol}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="theme-text-muted">Estado visual:</span>
                      <span
                        className={`font-semibold ${
                          linkEvalMap[selectedLink.id]?.visualState === 'error'
                            ? 'text-[var(--status-crit-text)]'
                            : 'theme-text-accent'
                        }`}
                      >
                        {linkEvalMap[selectedLink.id]?.displayValue ?? 'N/D'}
                      </span>
                    </div>
                  </div>

                  {/* Ítem de tráfico para el enlace */}
                  <div className="theme-surface-subtle p-2.5 space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-wider theme-text-secondary font-semibold">
                      Ítem de Tráfico
                    </div>
                    <LinkMetricItemPicker
                      sourceDeviceId={nodes.find((n) => n.id === selectedLink.sourceNodeId)?.deviceId}
                      targetDeviceId={nodes.find((n) => n.id === selectedLink.targetNodeId)?.deviceId}
                      siteDevices={allSiteDevices}
                      binding={selectedLink.metricBinding}
                      onSelectBinding={(binding) => {
                        const nextLinks = links.map((l) =>
                          l.id === selectedLink.id ? { ...l, metricBinding: binding } : l
                        );
                        setLinks(nextLinks);
                        persistTopology(nodes, nextLinks, true);
                        showToast(
                          binding
                            ? 'Ítem de tráfico asignado al enlace.'
                            : 'Ítem de tráfico quitado del enlace.'
                        );
                      }}
                      onSeedLiveItems={seedLiveItems}
                    />
                  </div>

                  {isConfigMode && (
                    <button
                      type="button"
                      onClick={() => handleDeleteLink(selectedLink.id)}
                      className="w-full py-1.5 rounded-[var(--radius-button)] bg-[var(--status-crit-bg)] border border-[var(--status-crit-border)] text-[var(--status-crit-text)] hover:brightness-110 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar Conexión
                    </button>
                  )}
                </div>
              </>
            )}
          </aside>
        )}
      </div>

      {/* Toast */}
      {toastMessage && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full theme-card-elevated ring-1 ring-[var(--accent-border)] text-xs font-medium theme-text-accent shadow-2xl">
          {toastMessage}
        </div>
      )}

      {/* FASE 1: Modales de confirmación (Ordenar amarillo / Reset rojo + sonido) */}
      <TopologyConfirmModals
        isOrderingOpen={isOrderingOpen}
        onConfirmOrder={handleConfirmOrder}
        onCancelOrder={handleCancelOrder}
        isResettingOpen={isResettingOpen}
        onConfirmReset={() => void handleConfirmReset()}
        onCancelReset={handleCancelReset}
      />
    </div>
  );
};