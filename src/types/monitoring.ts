/**
 * Types and interfaces for CMS Centro de Monitoreo de Sitios
 */

export type SiteId = 'CAP' | 'MER' | 'REC' | 'AXM' | 'CDS' | 'MOU' | 'PIE' | 'CR2' | 'AXF' | 'ACS' | 'COL' | 'AXI' | 'BRA' | 'IER' | 'IOU' | 'SUP' | 'ZAR' | 'LCH' | 'ROU' | 'PLR' | 'CER' | 'PPD' | 'POR' | 'STL' | 'URU' | 'PILAR';

export type FunctionalAreaId = 'infraestructura' | 'produccion' | 'cctv' | 'rrhh';

export type OperationalStatus = 'normal' | 'warning' | 'critical' | 'unknown' | 'high' | 'medium' | 'degraded';

export type DeviceCriticality = 'productive' | 'support';

export type DeviceType =
  | 'server'
  | 'esxi'
  | 'switch'
  | 'firewall'
  | 'router'
  | 'link'
  | 'ap'
  | 'storage'
  | 'scale'
  | 'datalogic'
  | 'ups'
  | 'dvx'
  | 'camera'
  | 'afip_camera'
  | 'pc'
  | 'clock'
  | 'turnstile'
  | 'prod_device'
  | 'access_point'
  | 'printer'
  | 'sensor'
  | 'controller'
  | 'cloud'
  | 'pserver'
  | 'pdu'
  | 'cooling'
  | 'border'
  | 'rack';

export type MetricPeriod = '1h' | '6h' | '24h' | '7d' | '30d';

export interface Site {
  id: SiteId;
  name: string;
  fullName: string;
  location: string;
  status: OperationalStatus;
  availability: number; // e.g. 99.8
  deviceCount: number; // A-06: number of devices in site (for weighted availability)
  operationalCount: number; // A-06: number of operational devices (availability > 0.01)
  lastUpdate: string;
  activeIncidentsCount: number;
  activeProductiveIncidents?: number;
  activeSupportAlerts?: number;
  implementedAreas: FunctionalAreaId[];
  description: string;
  events?: DeviceEvent[];
}

export interface FunctionalArea {
  id: FunctionalAreaId;
  name: string;
  code: string;
  description: string;
  iconName: string;
}

export interface DeviceCategory {
  id: string;
  areaId: FunctionalAreaId;
  name: string;
  deviceType: DeviceType;
  description: string;
}

export interface DeviceEvent {
  id: string;
  timestamp: string;
  severity: 'critical' | 'warning' | 'info';
  message: string;
  duration: string;
  status: 'active' | 'resolved';
  probableRootCauseId?: string;
  isProductive?: boolean;
}

export interface SwitchPort {
  id: number;
  name: string;
  description?: string;
  status: 'up' | 'down' | 'disabled';
  speed: string; // '1 Gbps', '10 Gbps SFP+', '100 Mbps'
  vlan: number;
  vlanName: string;
  trafficInMbps: number;
  trafficOutMbps: number;
  errors: number;
  connectedDevice?: string;
  poeStatus?: 'active' | 'off';
}

export interface DeviceTelemetry {
  // Common
  pingLatencyMs?: number;
  packetLossPercent?: number;
  uptimeDays?: number;

  // Server / ESXi
  cpuUsagePercent?: number;
  ramUsagePercent?: number;
  storageUsagePercent?: number;
  storagePartitions?: { name: string; totalGb: number; usedGb: number }[];
  services?: {
    itemid?: string;
    key?: string;
    serviceKey?: string;
    name: string;
    status: 'running' | 'stopped' | 'degraded';
    critical: boolean;
  }[];
  vmCount?: number;

  // Switch
  totalPorts?: number;
  portsTotal?: number;
  activePortsCount?: number;
  portsActive?: number;
  ports?: SwitchPort[];
  snmpEnabled?: boolean;
  snmpVersion?: 'SNMPv2c' | 'SNMPv3' | 'ICMP Only';

  // UPS (APC)
  inputVoltage?: number; // e.g. 224 V
  outputVoltage?: number; // e.g. 220 V
  batteryCapacityPercent?: number; // e.g. 100%
  batteryPercent?: number; // e.g. 100%
  batteryRuntimeMinutes?: number; // e.g. 48 min
  loadPercent?: number; // e.g. 38%
  powerLoadPercent?: number;
  batteryTemperatureC?: number; // e.g. 24 C
  powerSource?: 'utility' | 'battery' | 'bypass';

  // Camera / AFIP Camera
  rtspStatus?: 'active' | 'dropped' | 'unstable';
  fps?: number;
  bitrateKbps?: number;
  resolution?: string;

  // Access Point / Sensor / Controller
  clientsConnected?: number;
  batteryLevel?: number;
  latencyMs?: number;
  signalStrengthAvg?: string;
  doorState?: 'open' | 'closed';
  readersConnected?: number;
  outletsTotal?: number;
  outletsActive?: number;
  temperature?: number;

  // Link
  provider?: string;
  bandwidthMbps?: number;
  jitterMs?: number;

  // Production / RRHH
  firmwareVersion?: string;
  readingsCount?: number;
  lastSync?: string;
  mailboxes?: number;
  activeMailboxes?: number;
  concurrentCalls?: number;
  estimatedRuntimeMin?: number;

  // Storage
  humidity?: number;
  lastBackup?: string;
  fanSpeedPercent?: number;
}

export interface ZabbixTag {
  tag: string;
  value?: string;
}

export interface Device {
  id: string;
  name: string;
  hostname?: string;
  siteId: SiteId;
  areaId: FunctionalAreaId;
  categoryId: string;
  type: DeviceType;
  ip: string;
  model: string;
  status: OperationalStatus;
  availability: number;
  lastSeen: string;
  telemetry: DeviceTelemetry;
  events: DeviceEvent[];
  tags?: ZabbixTag[];
  criticality?: DeviceCriticality;
  isProductive?: boolean;
}

export interface TopologyHoverItemBinding {
  itemid: string;
  key: string;
  name: string;
  units?: string;
  hostid?: string;
}

export interface TopologyLinkMetricBinding {
  hostid: string;
  hostName?: string;
  itemid: string;
  key: string;
  name: string;
  units?: string;
}

export interface TopologyNode {
  id: string;
  deviceId?: string;
  siteId: SiteId;
  label: string;
  sublabel: string;
  type: DeviceType;
  role: 'core' | 'distribution' | 'access' | 'server' | 'firewall' | 'router' | 'ap' | 'other' | 'border' | 'storage' | 'database' | 'up' | 'cloud_archive' | 'backup' | 'telephony' | 'power_distribution' | 'cooling' | 'sensor' | 'access_control';
  x: number;
  y: number;
  status: OperationalStatus;
  ip: string;
  portsTotal?: number;
  portsActive?: number;
  criticality?: DeviceCriticality;
  isProductive?: boolean;
  cpuUsagePercent?: number;
  vmCount?: number;
  storageUsagePercent?: number;
  clientsConnected?: number;
  mailboxes?: number;
  bandwidthMbps?: number;
  concurrentCalls?: number;
  outletsTotal?: number;
  outletsActive?: number;
  temperature?: number;
  doorState?: 'open' | 'closed';
  readersConnected?: number;
  hoverItems?: TopologyHoverItemBinding[];
  uptimeText?: string;
  modelName?: string;
  /** Alias corto para la etiqueta del plano. Si falta, se deriva del nombre real. */
  shortLabel?: string;
  /** Override manual del sprite isométrico (catálogo de nodos_topologia). */
  spriteKey?: string;
  /** Tipo estructural del nodo: 'rack' actúa como contenedor multinodo. */
  kind?: 'host' | 'logical' | 'rack';
  /** Si el nodo vive dentro de un rack multinodo, ID del rack contenedor. */
  parentRackId?: string;
}

export interface TopologyLink {
  id: string;
  siteId: SiteId;
  sourceNodeId: string;
  sourcePort: string;
  targetNodeId: string;
  targetPort: string;
  speed: string;
  status: OperationalStatus;
  trafficRxMbps: number;
  trafficTxMbps: number;
  errors: number;
  vlan: string;
  isManual: boolean;
  discoveryProtocol?: 'LLDP' | 'CDP' | 'Manual' | 'SNMP' | 'RS485' | 'Ethernet' | 'Wiegand' | 'HTTPS' | 'SIP' | 'Modbus' | 'VMware vMotion' | 'VMware vCenter';
  metricBinding?: TopologyLinkMetricBinding;
}

export interface IncidentCorrelation {
  id: string;
  siteId: SiteId;
  title: string;
  severity: 'critical' | 'warning' | 'high' | 'medium';
  confidence: 'confirmed' | 'probable';
  rootCauseDeviceId: string;
  rootCauseDeviceName: string;
  rootCauseDescription: string;
  detectedAt: string;
  duration: string;
  affectedDevicesCount: number;
  affectedDeviceIds: string[];
  powerCorrelation: {
    isElectricalIssue: boolean;
    upsDeviceId: string;
    upsName: string;
    upsStatus: string;
    upsBatteryPercent: number;
    upsEstimatedRuntimeMin: number;
    diagnosisNote: string;
  };
}

export interface FloatingWindowItem {
  id: string;
  device: Device;
  period: MetricPeriod;
  x: number;
  y: number;
  minimized: boolean;
}

/**
 * Hierarchical Monitoring Configuration (Stage 1: Sites, Stage 2+: Hosts & Items)
 */
export interface HostMonitoringConfig {
  configured?: boolean;
  enabledHostIds?: string[];
  disabledHostIds?: string[];
  updatedAt?: string;
}

export type ItemBlockCategory = 'services' | 'custom' | 'core' | 'technical';

export interface ZabbixItemReading {
  itemid: string;
  name: string;
  key: string;
  value: string;
  units: string;
  valueType: number;
  lastClock: number;
}

export interface ItemMonitoringConfig {
  configured?: boolean;
  enabledItemIds?: string[];
  disabledItemIds?: string[];
  hideNativeWindowsServices?: boolean;
  technicalCountersEnabled?: boolean;
  updatedAt?: string;
  [key: string]: unknown;
}

export interface MonitoringConfig {
  version: number;
  enabledSites: string[];
  hostsConfig: Record<string, HostMonitoringConfig>;
  itemsConfig: Record<string, ItemMonitoringConfig>;
  updatedAt?: string;
}

export interface SiteCatalogEntry {
  code: string;
  name: string;
  location?: string;
  isFromDictionary: boolean;
}