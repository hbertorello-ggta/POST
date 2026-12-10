import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { EASE_OUT } from '../../lib/motion';
import {
  FloatingWindowItem,
  MetricPeriod,
  Device,
} from '../../types/monitoring';
import { DeviceIcon } from '../common/DeviceIcon';
import { StatusBadge } from '../common/StatusBadge';
import { fetchHostHistory, HostHistoryResponse } from '../../lib/zabbixApi';
import {
  X,
  Minimize2,
  Maximize2,
  Move,
  Activity,
  Layers,
  Zap,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';

interface FloatingWindowManagerProps {
  windows: FloatingWindowItem[];
  onCloseWindow: (windowId: string) => void;
  onToggleMinimize: (windowId: string) => void;
  onUpdatePosition: (windowId: string, x: number, y: number) => void;
  onUpdatePeriod: (windowId: string, period: MetricPeriod) => void;
  onOpenDeviceDetail: (device: Device) => void;
}

const FloatingMiniChart: React.FC<{ win: FloatingWindowItem }> = ({ win }) => {
  const [history, setHistory] = useState<HostHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!/^\d+$/.test(win.device.id)) {
      setLoading(false);
      return;
    }
    let active = true;
    const load = () => {
      fetchHostHistory(win.device.id, win.period)
        .then((res) => {
          if (active) setHistory(res);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    setLoading(true);
    load();
    const timer = window.setInterval(load, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [win.device.id, win.period]);

  const points = history?.points ?? [];
  if (loading && points.length === 0) {
    return (
      <div className="w-full h-28 flex items-center justify-center text-[10px] font-mono text-slate-400">
        Cargando Zabbix...
      </div>
    );
  }
  if (points.length === 0) {
    return (
      <div className="w-full h-28 flex items-center justify-center text-[10px] font-mono text-slate-500">
        Sin datos numéricos para {win.period}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="text-[10px] font-mono text-slate-400 truncate">
        {history?.primaryLabel} {history?.primaryUnit ? `(${history.primaryUnit})` : ''}
      </div>
      <div className="w-full h-28 pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 2, right: 2, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id={`grad-${win.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <XAxis dataKey="time" hide />
            <YAxis
              stroke="#475569"
              fontSize={9}
              tickLine={false}
              domain={history?.primaryUnit === '%' ? [0, 100] : ['auto', 'auto']}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0F172A',
                borderColor: '#334155',
                borderRadius: '6px',
                fontSize: '10px',
                fontFamily: 'monospace',
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              name={history?.primaryLabel ?? 'Valor'}
              stroke="#06B6D4"
              strokeWidth={1.5}
              fill={`url(#grad-${win.id})`}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export const FloatingWindowManager: React.FC<FloatingWindowManagerProps> = ({
  windows,
  onCloseWindow,
  onToggleMinimize,
  onUpdatePosition,
  onUpdatePeriod,
  onOpenDeviceDetail,
}) => {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleMouseDownHeader = (e: React.MouseEvent, win: FloatingWindowItem) => {
    setDraggingId(win.id);
    setDragOffset({
      x: e.clientX - win.x,
      y: e.clientY - win.y,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!draggingId) return;
    const newX = Math.max(10, Math.min(window.innerWidth - 360, e.clientX - dragOffset.x));
    const newY = Math.max(120, Math.min(window.innerHeight - 80, e.clientY - dragOffset.y));
    onUpdatePosition(draggingId, newX, newY);
  };

  const handleMouseUp = () => {
    setDraggingId(null);
  };

  return (
    <div
      className={`fixed inset-0 pointer-events-none z-50 overflow-hidden ${
        draggingId ? 'cursor-grabbing pointer-events-auto' : ''
      }`}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      <AnimatePresence>
      {windows.map((win) => {
        const { device, period, x, y, minimized } = win;
        const periods: MetricPeriod[] = ['1h', '6h', '24h', '7d'];

        return (
          <motion.div
            key={win.id}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="absolute pointer-events-auto w-80 theme-card-elevated overflow-hidden transition-shadow"
            style={{ left: `${x}px`, top: `${y}px`, backgroundColor: 'var(--bg-surface)' }}
          >
            {/* Draggable Window Header */}
            <div
              onMouseDown={(e) => handleMouseDownHeader(e, win)}
              className="px-3 py-2 theme-divider-b flex items-center justify-between cursor-move select-none"
              style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
            >
              <div className="flex items-center gap-2 truncate">
                <div
                  className="w-5 h-5 theme-pill-accent flex items-center justify-center shrink-0"
                  style={{ borderRadius: 'var(--radius-button)' }}
                >
                  <DeviceIcon type={device.type} className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-bold font-mono theme-text-primary truncate">
                  {device.name}
                </span>
                <span className="text-[10px] uppercase font-mono theme-text-muted">
                  {device.siteId}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => onToggleMinimize(win.id)}
                  className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
                  title={minimized ? 'Restaurar' : 'Minimizar'}
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onCloseWindow(win.id)}
                  className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                  title="Cerrar ventana flotante"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Window Body (When not minimized) */}
            {!minimized && (
              <div className="p-3 space-y-3">
                {/* Status & Key Metric Row */}
                <div className="flex items-center justify-between text-xs font-mono">
                  <StatusBadge status={device.status} size="sm" />
                  <span className="text-slate-400 text-[11px]">{device.ip}</span>
                </div>

                {/* Period Selector Tabs */}
                <div className="flex items-center justify-between gap-1 p-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono">
                  {periods.map((p) => (
                    <button
                      key={p}
                      onClick={() => onUpdatePeriod(win.id, p)}
                      className={`px-2 py-0.5 rounded transition-colors ${
                        period === p
                          ? 'bg-cyan-500/20 text-cyan-300 font-bold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>

                {/* Compact Mini Chart (Live Zabbix) */}
                <FloatingMiniChart win={win} />

                {/* Open full modal link */}
                <button
                  onClick={() => onOpenDeviceDetail(device)}
                  className="w-full py-1 text-center text-[11px] text-cyan-400 hover:text-cyan-300 font-mono border-t border-slate-800 pt-1.5 transition-colors"
                >
                  Abrir análisis completo →
                </button>
              </div>
            )}
          </motion.div>
        );
      })}
      </AnimatePresence>
    </div>
  );
};
