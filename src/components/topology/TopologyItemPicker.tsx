import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  RefreshCw,
  Search,
  Sparkles,
  Wifi,
} from 'lucide-react';
import {
  Device,
  TopologyHoverItemBinding,
  TopologyLinkMetricBinding,
  ZabbixItemReading,
} from '../../types/monitoring';
import { buildSyntheticItemsForDevice } from '../../lib/itemClassification';
import { fetchHostTelemetry } from '../../lib/zabbixApi';
import { formatZabbixReadingValue } from '../../lib/topologyStorage';

function isTrafficLikeItem(item: ZabbixItemReading): boolean {
  const txt = `${item.name} ${item.key}`.toLowerCase();
  return (
    txt.includes('net.if') ||
    txt.includes('bits') ||
    txt.includes('bytes') ||
    txt.includes('traffic') ||
    txt.includes('tráfico') ||
    txt.includes('trafico') ||
    txt.includes('bandwidth') ||
    txt.includes('in') ||
    txt.includes('out') ||
    txt.includes('octets') ||
    txt.includes('throughput')
  );
}

interface NodeHoverItemPickerProps {
  hostId?: string;
  siteDevices: Device[];
  selectedItems: TopologyHoverItemBinding[];
  onChange: (nextItems: TopologyHoverItemBinding[]) => void;
  onSeedLiveItems: (items: ZabbixItemReading[], hostid: string) => void;
}

export const NodeHoverItemPicker: React.FC<NodeHoverItemPickerProps> = ({
  hostId,
  siteDevices,
  selectedItems,
  onChange,
  onSeedLiveItems,
}) => {
  const [activeHostId, setActiveHostId] = useState<string>(
    hostId || siteDevices[0]?.id || ''
  );
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<ZabbixItemReading[]>([]);
  const [loading, setLoading] = useState(false);
  const [sourceTag, setSourceTag] = useState<'zabbix' | 'simulado'>('zabbix');

  useEffect(() => {
    if (hostId) setActiveHostId(hostId);
  }, [hostId]);

  const loadItems = async (targetHostId: string) => {
    if (!targetHostId) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchHostTelemetry(targetHostId);
      setItems(res.items);
      setSourceTag('zabbix');
      onSeedLiveItems(res.items, targetHostId);
    } catch {
      const dev = siteDevices.find((d) => d.id === targetHostId);
      const fallback = dev ? buildSyntheticItemsForDevice(dev) : [];
      setItems(fallback);
      setSourceTag('simulado');
      onSeedLiveItems(fallback, targetHostId);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadItems(activeHostId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeHostId]);

  const selectedIds = useMemo(
    () => new Set(selectedItems.map((i) => i.itemid)),
    [selectedItems]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items.slice(0, 60);
    return items
      .filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          it.key.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [items, search]);

  const toggleItem = (it: ZabbixItemReading) => {
    if (selectedIds.has(it.itemid)) {
      onChange(selectedItems.filter((s) => s.itemid !== it.itemid));
    } else {
      onChange([
        ...selectedItems,
        {
          itemid: it.itemid,
          key: it.key,
          name: it.name,
          units: it.units,
          hostid: activeHostId,
        },
      ]);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-wider theme-text-accent font-semibold">
          Ítems visibles al pasar el mouse ({selectedItems.length})
        </span>
        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-[var(--radius-button)] theme-surface-subtle theme-text-muted">
          {sourceTag === 'zabbix' ? 'Zabbix Live' : 'Fallback'}
        </span>
      </div>

      {/* Selector de host si el nodo no está ligado o se desea consultar otro equipo */}
      {siteDevices.length > 0 && (
        <div className="flex items-center gap-1.5">
          <select
            value={activeHostId}
            onChange={(e) => setActiveHostId(e.target.value)}
            className="theme-input flex-1 px-2 py-1.5 text-[11px] font-mono"
          >
            {siteDevices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.ip})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadItems(activeHostId)}
            className="theme-btn p-1.5"
            title="Recargar ítems del host"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin theme-text-accent' : ''}`} />
          </button>
        </div>
      )}

      {/* Buscador de ítems */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 theme-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar ítem (CPU, ping, tráfico, puertos...)"
          className="theme-input w-full pl-8 pr-2.5 py-1.5 text-[11px]"
        />
      </div>

      {/* Lista de ítems */}
      <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
        {loading && items.length === 0 ? (
          <div className="text-[11px] theme-text-muted py-4 text-center font-mono">
            Cargando ítems del host...
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-[11px] theme-text-muted py-4 text-center font-mono">
            No se encontraron ítems.
          </div>
        ) : (
          filtered.map((it) => {
            const isChecked = selectedIds.has(it.itemid);
            const val = formatZabbixReadingValue(it.value, it.units);
            return (
              <button
                key={it.itemid}
                type="button"
                onClick={() => toggleItem(it)}
                className={`w-full text-left p-2 rounded-[var(--radius-button)] border transition-colors flex items-start justify-between gap-2 ${
                  isChecked
                    ? 'theme-pill-accent theme-text-primary'
                    : 'theme-surface-subtle theme-text-secondary hover:border-[var(--accent-primary)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium truncate">{it.name}</div>
                  <div className="text-[9px] font-mono theme-text-muted truncate">{it.key}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded-[var(--radius-button)] ${
                      val.isError
                        ? 'bg-[var(--status-crit-bg)] text-[var(--status-crit-text)]'
                        : 'bg-[var(--bg-surface)] theme-text-accent'
                    }`}
                  >
                    {val.formatted}
                  </span>
                  <span
                    className={`w-4 h-4 rounded-[var(--radius-button)] flex items-center justify-center border ${
                      isChecked
                        ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--text-on-accent)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

interface LinkMetricItemPickerProps {
  sourceDeviceId?: string;
  targetDeviceId?: string;
  siteDevices: Device[];
  binding?: TopologyLinkMetricBinding;
  onSelectBinding: (binding: TopologyLinkMetricBinding | undefined) => void;
  onSeedLiveItems: (items: ZabbixItemReading[], hostid: string) => void;
}

export const LinkMetricItemPicker: React.FC<LinkMetricItemPickerProps> = ({
  sourceDeviceId,
  targetDeviceId,
  siteDevices,
  binding,
  onSelectBinding,
  onSeedLiveItems,
}) => {
  const defaultHost =
    binding?.hostid || sourceDeviceId || targetDeviceId || siteDevices[0]?.id || '';
  const [activeHostId, setActiveHostId] = useState<string>(defaultHost);
  const [search, setSearch] = useState('');
  const [onlyTraffic, setOnlyTraffic] = useState(true);
  const [items, setItems] = useState<ZabbixItemReading[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (binding?.hostid) setActiveHostId(binding.hostid);
    else if (sourceDeviceId) setActiveHostId(sourceDeviceId);
    else if (targetDeviceId) setActiveHostId(targetDeviceId);
  }, [binding?.hostid, sourceDeviceId, targetDeviceId]);

  const loadItems = async (targetHostId: string) => {
    if (!targetHostId) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchHostTelemetry(targetHostId);
      setItems(res.items);
      onSeedLiveItems(res.items, targetHostId);
    } catch {
      const dev = siteDevices.find((d) => d.id === targetHostId);
      const fallback = dev ? buildSyntheticItemsForDevice(dev) : [];
      setItems(fallback);
      onSeedLiveItems(fallback, targetHostId);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadItems(activeHostId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeHostId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = items;
    if (onlyTraffic) {
      const trafficOnly = items.filter(isTrafficLikeItem);
      if (trafficOnly.length > 0) list = trafficOnly;
    }
    if (!q) return list.slice(0, 70);
    return list
      .filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          it.key.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [items, search, onlyTraffic]);

  const activeHostName = siteDevices.find((d) => d.id === activeHostId)?.name;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-mono uppercase tracking-wider theme-text-accent font-semibold flex items-center gap-1">
          <Activity className="w-3 h-3" />
          Ítem de Transferencia de Datos
        </span>
        {binding && (
          <button
            type="button"
            onClick={() => onSelectBinding(undefined)}
            className="text-[10px] font-mono text-[var(--status-crit-text)] hover:underline"
          >
            Quitar ítem
          </button>
        )}
      </div>

      {/* Accesos rápidos a Origen / Destino */}
      <div className="flex flex-wrap gap-1.5">
        {sourceDeviceId && (
          <button
            type="button"
            onClick={() => setActiveHostId(sourceDeviceId)}
            className={`px-2 py-1 rounded-[var(--radius-button)] text-[10px] font-mono border ${
              activeHostId === sourceDeviceId
                ? 'theme-pill-accent'
                : 'bg-[var(--bg-surface)] border-[var(--border-color)] theme-text-muted hover:text-[var(--text-primary)]'
            }`}
          >
            Host Origen
          </button>
        )}
        {targetDeviceId && targetDeviceId !== sourceDeviceId && (
          <button
            type="button"
            onClick={() => setActiveHostId(targetDeviceId)}
            className={`px-2 py-1 rounded-[var(--radius-button)] text-[10px] font-mono border ${
              activeHostId === targetDeviceId
                ? 'theme-pill-accent'
                : 'bg-[var(--bg-surface)] border-[var(--border-color)] theme-text-muted hover:text-[var(--text-primary)]'
            }`}
          >
            Host Destino
          </button>
        )}
        <button
          type="button"
          onClick={() => setOnlyTraffic((v) => !v)}
          className={`ml-auto px-2 py-1 rounded-[var(--radius-button)] text-[10px] font-mono border flex items-center gap-1 ${
            onlyTraffic
              ? 'bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-[var(--status-ok-text)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-color)] theme-text-muted'
          }`}
          title="Filtrar ítems de interfaces y transferencia de red"
        >
          <Wifi className="w-3 h-3" />
          Solo Red
        </button>
      </div>

      {siteDevices.length > 0 && (
        <div className="flex items-center gap-1.5">
          <select
            value={activeHostId}
            onChange={(e) => setActiveHostId(e.target.value)}
            className="theme-input flex-1 px-2 py-1.5 text-[11px] font-mono"
          >
            {siteDevices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.ip})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadItems(activeHostId)}
            className="theme-btn p-1.5"
            title="Refrescar ítems"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin theme-text-accent' : ''}`} />
          </button>
        </div>
      )}

      <div className="relative">
        <Search className="w-3.5 h-3.5 theme-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar interfaz, puerto o ítem (ej. Gi1/0/1, Bits)..."
          className="theme-input w-full pl-8 pr-2.5 py-1.5 text-[11px]"
        />
      </div>

      <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
        {loading && items.length === 0 ? (
          <div className="text-[11px] theme-text-muted py-4 text-center font-mono">
            Consultando ítems del equipo...
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-[11px] theme-text-muted py-4 text-center font-mono">
            Sin resultados. Probá desactivar "Solo Red".
          </div>
        ) : (
          filtered.map((it) => {
            const isSelected = binding?.itemid === it.itemid;
            const val = formatZabbixReadingValue(it.value, it.units);
            return (
              <button
                key={it.itemid}
                type="button"
                onClick={() =>
                  onSelectBinding({
                    hostid: activeHostId,
                    hostName: activeHostName,
                    itemid: it.itemid,
                    key: it.key,
                    name: it.name,
                    units: it.units,
                  })
                }
                className={`w-full text-left p-2 rounded-[var(--radius-button)] border transition-colors flex items-start justify-between gap-2 ${
                  isSelected
                    ? 'theme-pill-accent theme-text-primary ring-1 ring-[var(--accent-primary)]'
                    : 'theme-surface-subtle theme-text-secondary hover:border-[var(--accent-primary)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium truncate flex items-center gap-1">
                    {isSelected && <Sparkles className="w-3 h-3 theme-text-accent shrink-0" />}
                    <span className="truncate">{it.name}</span>
                  </div>
                  <div className="text-[9px] font-mono theme-text-muted truncate">{it.key}</div>
                </div>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-[var(--radius-button)] shrink-0 ${
                    val.isError
                      ? 'bg-[var(--status-crit-bg)] text-[var(--status-crit-text)]'
                      : val.numeric !== null && val.numeric > 0
                      ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-text)]'
                      : 'bg-[var(--bg-surface)] theme-text-muted'
                  }`}
                >
                  {val.formatted}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
