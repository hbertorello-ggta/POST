import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Device, Site, SiteId, FunctionalAreaId } from '../../types/monitoring';
import {
  Search,
  Command,
  Home,
  LayoutDashboard,
  Globe,
  Settings,
  Clock,
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface GlobalCommandPaletteProps {
  devices: Device[];
  sites: Site[];
  enabledSites: SiteId[];
  enabledAreas: FunctionalAreaId[];
  isOpen: boolean;
  onClose: () => void;
  onSelectDevice: (device: Device) => void;
  onSelectSite: (siteId: SiteId) => void;
  onNavigateHome: () => void;
  onNavigateGlobalArea: (areaId: FunctionalAreaId) => void;
  onOpenSettings: () => void;
  onTogglePause: () => void;
  isPaused: boolean;
  isLive: boolean;
}

// Preset commands for quick actions
const PRESET_COMMANDS = [
  {
    id: 'home',
    label: 'Ir a Inicio',
    shortcut: '⌘H',
    Icon: Home,
    action: 'navigateHome',
  },
  {
    id: 'overview',
    label: 'Vista General',
    shortcut: '⌘O',
    Icon: LayoutDashboard,
    action: 'navigateOverview',
  },
  {
    id: 'global_area',
    label: 'Área Global',
    shortcut: '⌘G',
    Icon: Globe,
    action: 'navigateGlobalArea',
  },
  {
    id: 'settings',
    label: 'Configuración',
    shortcut: '⌘S',
    Icon: Settings,
    action: 'openSettings',
  },
  {
    id: 'toggle_pause',
    label: (p: boolean) => (p ? 'Reanudar Live' : 'Pausar Live'),
    shortcut: '⏸',
    Icon: Clock,
    action: 'togglePause',
  },
];

type CommandItem = {
  type: 'device' | 'site' | 'command';
  value: Device | SiteId | string;
  label: string;
  Icon: typeof Search;
  shortcut?: string;
};

type CommandType = 'home' | 'overview' | 'global_area' | 'settings' | 'toggle_pause';

interface PresetCommand {
  id: string;
  label: string | ((p: boolean) => string);
  shortcut: string;
  Icon: typeof Search;
  action: CommandType;
}

export const GlobalCommandPalette: React.FC<GlobalCommandPaletteProps> = ({
  devices,
  sites,
  enabledSites,
  enabledAreas,
  isOpen,
  onClose,
  onSelectDevice,
  onSelectSite,
  onNavigateHome,
  onNavigateGlobalArea,
  onOpenSettings,
  onTogglePause,
  isPaused,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
    }
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  const q = query.trim().toLowerCase();

  // Filter devices by search
  const filteredDevices = useMemo(() => {
    if (!q) return [];
    return devices
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.ip.toLowerCase().includes(q) ||
          (d.hostname && d.hostname.toLowerCase().includes(q))
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [devices, q]);

  // Filter sites by search
  const filteredSites = useMemo(() => {
    if (!q) return [];
    return sites.filter((s) => s.name.toLowerCase().includes(q) || s.location.toLowerCase().includes(q));
  }, [sites, q]);

  // Build the commands list
  const commands: CommandItem[] = useMemo(() => {
    const result: CommandItem[] = [];

    if (q.length === 0) {
      // Show preset commands when no query
      PRESET_COMMANDS.forEach((cmd) => {
        const label = typeof cmd.label === 'function' ? cmd.label(isPaused) : cmd.label;
        result.push({
          type: 'command',
          value: cmd.action,
          label,
          Icon: cmd.Icon,
          shortcut: cmd.shortcut,
        });
      });

      // Show enabled sites
      enabledSites.slice(0, 5).forEach((siteId) => {
        const site = sites.find((s) => s.id === siteId);
        if (site) {
          result.push({
            type: 'site',
            value: siteId,
            label: site.name,
            Icon: Globe,
          });
        }
      });
    } else {
      // Show filtered devices - use map to add to result
      filteredDevices.map((dev) => ({
        type: 'device' as const,
        value: dev,
        label: `${dev.name} (${dev.siteId})`,
        Icon: Search,
      })).forEach(item => {
        result.push({
          type: item.type,
          value: item.value,
          label: item.label,
          Icon: item.Icon,
        });
      });
      
      // Show filtered sites
      filteredSites.map((s) => ({
        type: 'site' as const,
        value: s.id,
        label: `${s.name} · ${s.location}`,
        Icon: Globe,
      })).forEach(item => {
        result.push({
          type: item.type,
          value: item.value,
          label: item.label,
          Icon: item.Icon,
        });
      });
    }

    return result;
  }, [q, filteredDevices, filteredSites, enabledSites, sites, isPaused]);

  const handleSelect = useCallback((item: CommandItem) => {
    switch (item.type) {
      case 'device':
        onSelectDevice(item.value as Device);
        break;
      case 'site':
        onSelectSite(item.value as SiteId);
        break;
      case 'command':
        switch (item.value) {
          case 'navigateHome':
            onNavigateHome();
            break;
          case 'navigateGlobalArea':
            onNavigateGlobalArea(enabledAreas[0] || 'infraestructura');
            break;
          case 'openSettings':
            onOpenSettings();
            break;
          case 'togglePause':
            onTogglePause();
            break;
        }
    }
    onClose();
  }, [onSelectDevice, onSelectSite, onNavigateHome, onNavigateGlobalArea, enabledAreas, onOpenSettings, onTogglePause, onClose]);

  // Navigate with keyboard
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (commands.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % commands.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + commands.length) % commands.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (commands[selectedIndex]) {
          handleSelect(commands[selectedIndex]);
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, commands, selectedIndex, handleSelect]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      onClick={onClose}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

      {/* Command Palette */}
      <div
        className="relative z-10 w-full max-w-lg mx-4 sm:mx-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="theme-card-elevated rounded-2xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-700/60">
            <Command className="w-4 h-4 theme-text-accent" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar dispositivos, sitios o comandos..."
              className="flex-1 text-xs font-mono theme-input px-0 py-0 outline-none"
              onKeyDown={(e) => e.key === 'Escape' && onClose()}
            />
            <div className="text-[10px] font-mono theme-text-muted">
              ⌘K
            </div>
          </div>

          {/* Results */}
          <div className="max-h-96 overflow-y-auto">
            {commands.length === 0 && (
              <div className="px-4 py-6 text-center text-xs font-mono theme-text-muted">
                No se encontraron resultados
              </div>
            )}

            {commands.map((item, idx) => {
              const Icon = item.Icon;
              const presetCmd = PRESET_COMMANDS.find((c) => c.action === item.value) as PresetCommand | undefined;
              const label =
                presetCmd?.label && typeof presetCmd.label === 'function'
                  ? presetCmd.label(isPaused)
                  : item.label;

              // Build key using template literal for better clarity
              const key = `${item.type}-${String(item.value)}`;

              return (
                <button
                  key={key}
                  onClick={() => handleSelect(item)}
                  className={cn(
                    'w-full text-left px-4 py-2.5 text-xs font-mono flex items-center gap-3 hover:bg-slate-700/40 transition-colors',
                    idx === selectedIndex && 'bg-cyan-950/40 ring-1 ring-cyan-500'
                  )}
                >
                  <Icon className="w-4 h-4 theme-text-muted" />
                  <div className="flex-1">
                    <div className="font-medium theme-text-primary">{label}</div>
                    {item.shortcut && (
                      <div className="text-[10px] theme-text-muted">{item.shortcut}</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Footer Shortcuts */}
          <div className="border-t border-slate-700/60 px-4 py-2 text-[10px] font-mono theme-text-muted flex justify-between">
            <span>↑↓ Navegar, Enter seleccionar, Esc cerrar</span>
            <span>Ctrl+K para abrir</span>
          </div>
        </div>
      </div>
    </div>
  );
};