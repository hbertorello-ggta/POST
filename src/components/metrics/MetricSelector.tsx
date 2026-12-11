import React, { useState, useMemo } from 'react';
import { Device, DeviceTelemetry, DeviceType } from '../../types/monitoring';
import { Search, ChevronDown, ChevronUp, Filter, BarChart3 } from 'lucide-react';
import { cn } from '../../lib/utils';

interface MetricSelectorProps {
  devices: Device[];
  selectedDeviceId?: string | null;
  selectedMetric?: string;
  onSelectDevice: (deviceId: string) => void;
  onSelectMetric: (metricKey: string) => void;
  placeholder?: string;
}

// Preset metrics with human-readable names
const PRESET_METRICS = [
  { key: 'cpuUsagePercent', label: 'CPU %', unit: '%', deviceTypes: ['server', 'esxi'] },
  { key: 'ramUsagePercent', label: 'RAM %', unit: '%', deviceTypes: ['server', 'esxi'] },
  { key: 'storageUsagePercent', label: 'Disco %', unit: '%', deviceTypes: ['server', 'storage'] },
  { key: 'pingLatencyMs', label: 'Latencia', unit: 'ms', deviceTypes: ['server', 'switch', 'router', 'firewall'] },
  { key: 'packetLossPercent', label: 'Perdida PKT', unit: '%', deviceTypes: ['server', 'switch', 'router', 'firewall', 'link'] },
  { key: 'availability', label: 'Disponibilidad', unit: '%', deviceTypes: ['server', 'esxi'] },
  { key: 'batteryPercent', label: 'Batería', unit: '%', deviceTypes: ['ups'] },
  { key: 'temperature', label: 'Temp', unit: '°C', deviceTypes: ['cooling', 'ups', 'server'] },
  { key: 'clientsConnected', label: 'Clientes', unit: '', deviceTypes: ['ap', 'switch', 'controller'] },
  { key: 'rtspStatus', label: 'RTSP', unit: '', deviceTypes: ['camera'] },
];

export function MetricSelector({
  devices,
  selectedDeviceId,
  selectedMetric,
  onSelectDevice,
  onSelectMetric,
  placeholder = 'Seleccionar...',
}: MetricSelectorProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showDeviceDropdown, setShowDeviceDropdown] = useState(false);
  const [showMetricDropdown, setShowMetricDropdown] = useState(false);

  // Filter devices by search
  const filteredDevices = useMemo(() => {
    return devices
      .filter((d) =>
        d.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (d.hostname && d.hostname.toLowerCase().includes(searchTerm.toLowerCase())) ||
        d.ip.includes(searchTerm)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [devices, searchTerm]);

  // Get available metrics for selected device
  const availableMetrics = useMemo(() => {
    if (!selectedDeviceId) return [];
    const device = devices.find((d) => d.id === selectedDeviceId);
    if (!device) return [];
    
    return PRESET_METRICS.filter((m) =>
      m.deviceTypes.includes(device.type) ||
      (device.telemetry[m.key as keyof typeof device.telemetry] !== undefined)
    );
  }, [devices, selectedDeviceId]);

  const selectedDevice = devices.find((d) => d.id === selectedDeviceId);

  return (
    <div className="flex flex-col sm:flex-row items-stretch gap-2">
      {/* Device Selector */}
      <div className="relative flex-1">
        <button
          onClick={() => setShowDeviceDropdown(!showDeviceDropdown)}
          className={cn(
            'w-full px-3 py-2 text-left text-xs font-mono rounded theme-card border border-slate-700/60',
            'bg-slate-800/60 hover:bg-slate-700/60 transition-colors flex items-center justify-between'
          )}
        >
          <span className="truncate">
            {selectedDevice
              ? `${selectedDevice.name}${selectedDevice.hostname ? ' (' + selectedDevice.hostname + ')' : ''}`
              : placeholder}
          </span>
          {showDeviceDropdown ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>

        {showDeviceDropdown && (
          <div className="absolute top-full left-0 right-0 mt-1 max-h-60 overflow-y-auto theme-card border border-slate-700/60 rounded-xl shadow-xl z-50">
            {filteredDevices.length === 0 ? (
              <div className="p-2 text-xs text-slate-400">No se encontraron dispositivos</div>
            ) : (
              filteredDevices.map((device) => (
                <button
                  key={device.id}
                  onClick={() => {
                    onSelectDevice(device.id);
                    setShowDeviceDropdown(false);
                    setSearchTerm('');
                  }}
                  className={cn(
                    'w-full px-3 py-2 text-left text-xs font-mono hover:bg-slate-700/60 rounded',
                    device.id === selectedDeviceId && 'bg-cyan-950/60 ring-1 ring-cyan-500'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span>{device.name}</span>
                    {device.hostname && (
                      <span className="text-slate-400">{device.hostname}</span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">{device.ip}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Metric Selector */}
      <div className="relative flex-1">
        <button
          onClick={() => setShowMetricDropdown(!showMetricDropdown)}
          disabled={!selectedDeviceId}
          className={cn(
            'w-full px-3 py-2 text-left text-xs font-mono rounded theme-card border border-slate-700/60',
            'bg-slate-800/60 hover:bg-slate-700/60 transition-colors flex items-center justify-between disabled:opacity-50 disabled:cursor-not-allowed'
          )}
        >
          <span className={selectedMetric ? 'text-slate-200' : 'text-slate-400'}>
            {selectedMetric
              ? availableMetrics.find((m) => m.key === selectedMetric)?.label || selectedMetric
              : placeholder}
          </span>
          {showMetricDropdown ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>

        {showMetricDropdown && (
          <div className="absolute top-full left-0 right-0 mt-1 max-h-60 overflow-y-auto theme-card border border-slate-700/60 rounded-xl shadow-xl z-50">
            {availableMetrics.length === 0 ? (
              <div className="p-2 text-xs text-slate-400">No hay métricas disponibles</div>
            ) : (
              availableMetrics.map((metric) => (
                <button
                  key={metric.key}
                  onClick={() => {
                    onSelectMetric(metric.key);
                    setShowMetricDropdown(false);
                  }}
                  className={cn(
                    'w-full px-3 py-2 text-left text-xs font-mono hover:bg-slate-700/60 rounded flex items-center justify-between',
                    metric.key === selectedMetric && 'bg-cyan-950/60 ring-1 ring-cyan-500'
                  )}
                >
                  <span>{metric.label}</span>
                  <span className="text-slate-400 text-[10px]">({metric.unit})</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}