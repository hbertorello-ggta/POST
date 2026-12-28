import React, { useState, useMemo } from 'react';
import { DeviceEvent, OperationalStatus } from '../../types/monitoring';
import { AlertTriangle, Search, Download, X, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '../../lib/utils';

interface EventListProps {
  events: DeviceEvent[];
  title?: string;
  maxItems?: number;
  showFilters?: boolean;
  onExport?: (events: DeviceEvent[]) => void;
}

const SEVERITY_COLORS = {
  critical: 'text-rose-400 bg-rose-950/40 border-rose-900/60',
  warning: 'text-amber-400 bg-amber-950/30 border-amber-900/40',
  info: 'text-cyan-400 bg-cyan-950/30 border-cyan-900/40',
};

const STATUS_COLORS = {
  active: 'text-rose-300 bg-rose-500/20 border-rose-500/40',
  resolved: 'text-emerald-300 bg-emerald-500/20 border-emerald-500/40',
};

export function EventList({
  events,
  title = 'Eventos',
  maxItems = 20,
  showFilters = true,
  onExport,
}: EventListProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSeverity, setSelectedSeverity] = useState<'all' | OperationalStatus>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'active' | 'resolved'>('all');
  const [showExportDropdown, setShowExportDropdown] = useState(false);

  const filteredEvents = useMemo(() => {
    return events
      .filter((event) => {
        const matchesSearch =
          event.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
          event.id.toLowerCase().includes(searchTerm.toLowerCase());

        const matchesSeverity = selectedSeverity === 'all' || event.severity === selectedSeverity;

        const matchesStatus =
          selectedStatus === 'all' || event.status === selectedStatus;

        return matchesSearch && matchesSeverity && matchesStatus;
      })
      .slice(0, maxItems);
  }, [events, searchTerm, selectedSeverity, selectedStatus, maxItems]);

  const handleExportCSV = () => {
    if (!onExport) {
      // Default CSV export
      const csvContent = [
        ['id', 'timestamp', 'severity', 'message', 'duration', 'status'].join(','),
        ...filteredEvents.map((e) =>
          [
            e.id,
            e.timestamp,
            e.severity,
            e.message,
            e.duration,
            e.status,
          ].join(',')
        ),
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `eventos_${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const activeIncidents = filteredEvents.filter((e) => e.severity === 'critical' && e.status === 'active').length;
  const warningAlerts = filteredEvents.filter((e) => e.severity === 'warning' && e.status === 'active').length;

  return (
    <div className="space-y-3">
      {/* Header with Summary */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-200">
            {title}
          </h3>
          {activeIncidents > 0 && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-950/60 text-rose-300 border border-rose-800/40">
              {activeIncidents}
            </span>
          )}
        </div>
        
        {/* Controls */}
        <div className="flex items-center gap-2">
          {showFilters && (
            <div className="relative">
              <button
                onClick={() => setShowExportDropdown(!showExportDropdown)}
                className="flex items-center gap-1.5 px-2 py-0.5 text-xs font-mono rounded theme-surface-subtle hover:theme-text-accent transition-colors border border-slate-700/60"
              >
                <Download className="w-3 h-3" />
                Exportar
                {showExportDropdown ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              
              {showExportDropdown && (
                <div className="absolute top-full md:right-0 mb-2 p-2 rounded-xl theme-card border border-slate-700/60 shadow-xl z-50">
                  <button
                    onClick={handleExportCSV}
                    className="w-full text-left px-2 py-1.5 text-xs font-mono rounded hover:bg-slate-800/60 transition-colors flex items-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Active Summary */}
      {filteredEvents.length > 0 && warningAlerts > 0 && (
        <div className="flex items-center gap-3 p-2.5 rounded-lg bg-amber-950/20 border border-amber-900/40 text-xs">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          <span className="font-mono text-amber-200">{warningAlerts} alertas activas de advertencia</span>
        </div>
      )}

      {showFilters && (
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar eventos..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-6 pr-2 py-1 text-xs font-mono rounded theme-card border border-slate-700/60 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-slate-700/60"
              >
                <X className="w-2.5 h-2.5 text-slate-400" />
              </button>
            )}
          </div>

          {/* Severity Filter */}
          <div className="relative">
            <select
              value={selectedSeverity}
              onChange={(e) => setSelectedSeverity(e.target.value as 'all' | OperationalStatus)}
              className="appearance-none px-2 py-1 text-xs font-mono rounded theme-card border border-slate-700/60 bg-slate-800/60 pr-6 hover:bg-slate-700/60"
            >
              <option value="all">Todos</option>
              <option value="critical" className="text-rose-400">Crítico</option>
              <option value="warning" className="text-amber-400">Advertencia</option>
              <option value="info" className="text-cyan-400">Info</option>
            </select>
            <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
          </div>

          {/* Status Filter */}
          <div className="relative">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as 'all' | 'active' | 'resolved')}
              className="appearance-none px-2 py-1 text-xs font-mono rounded theme-card border border-slate-700/60 bg-slate-800/60 pr-6 hover:bg-slate-700/60"
            >
              <option value="all">Todos</option>
              <option value="active" className="text-rose-400">Activos</option>
              <option value="resolved" className="text-emerald-400">Resueltos</option>
            </select>
            <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
          </div>
        </div>
      )}

      {/* Events List */}
      <div className="space-y-1 max-h-60 overflow-y-auto pr-0.5">
        {filteredEvents.length === 0 ? (
          <div className="text-center py-4 text-xs text-slate-400 font-mono">
            No se encontraron eventos
          </div>
        ) : (
          filteredEvents.map((event) => (
            <div
              key={event.id}
              className={cn(
                'p-2.5 rounded-lg border text-xs flex items-start justify-between gap-2',
                SEVERITY_COLORS[event.severity]
              )}
            >
              <div className="space-y-0.5 flex-1 min-w-0">
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                  <span className="font-semibold truncate">{event.message}</span>
                </div>
                <div className="text-[10px] text-slate-400/80 font-mono">
                  {event.timestamp} · Duración: {event.duration}
                </div>
              </div>
              <span
                className={cn(
                  'text-[10px] font-mono px-1.5 py-0.5 rounded uppercase font-bold shrink-0',
                  STATUS_COLORS[event.status]
                )}
              >
                {event.status === 'active' ? 'activo' : 'resuelto'}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}