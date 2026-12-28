import { DeviceType, TopologyNode } from '../types/monitoring';

export type TopologySpriteCategory =
  | 'rack'
  | 'network'
  | 'wireless'
  | 'cctv'
  | 'server'
  | 'endpoint'
  | 'printer'
  | 'power'
  | 'cloud'
  | 'cable';

export interface TopologySprite {
  key: string;
  label: string;
  file: string;
  width: number;
  height: number;
  /** Ancho base en px del plano (zoom 100%). */
  displayWidth: number;
  category: TopologySpriteCategory;
}

export const TOPOLOGY_SPRITE_CATEGORY_LABEL: Record<TopologySpriteCategory, string> = {
  rack: 'Racks y gabinetes',
  network: 'Red y switching',
  wireless: 'WiFi y enlaces',
  cctv: 'CCTV',
  server: 'Servidores y almacenamiento',
  endpoint: 'Endpoints',
  printer: 'Impresión',
  power: 'Energía',
  cloud: 'Internet y nube',
  cable: 'Cables',
};

/**
 * Catálogo de sprites isométricos 2.5D.
 * Los archivos viven en /public/equipment y tienen canal alfa real.
 * displayWidth está calibrado a ojo para que cada equipo mantenga una
 * proporción creíble sobre el plano (switch ancho y bajo, server alto, etc.).
 */
export const TOPOLOGY_SPRITES: TopologySprite[] = [
  {
    key: 'rack-network-cabinet',
    label: 'Rack comunicaciones 24U',
    file: '/equipment/rack-network-cabinet.png',
    width: 158,
    height: 250,
    displayWidth: 74,
    category: 'rack',
  },
  {
    key: 'rack-wall-mount',
    label: 'Rack mural compacto 12U',
    file: '/equipment/rack-wall-mount.png',
    width: 205,
    height: 210,
    displayWidth: 74,
    category: 'rack',
  },
  {
    key: 'rack-open-frame',
    label: 'Rack abierto 2 postes',
    file: '/equipment/rack-open-frame.png',
    width: 130,
    height: 270,
    displayWidth: 66,
    category: 'rack',
  },
  {
    key: 'rack-datacenter-42u',
    label: 'Rack datacenter 42U',
    file: '/equipment/rack-datacenter-42u.png',
    width: 140,
    height: 280,
    displayWidth: 76,
    category: 'rack',
  },
  {
    key: 'switch-24-port',
    label: 'Switch 24 puertos',
    file: '/equipment/switch-24-port.png',
    width: 389,
    height: 134,
    displayWidth: 128,
    category: 'network',
  },
  {
    key: 'switch-48-port',
    label: 'Switch 48 puertos',
    file: '/equipment/switch-48-port.png',
    width: 354,
    height: 131,
    displayWidth: 138,
    category: 'network',
  },
  {
    key: 'firewall-appliance',
    label: 'Firewall / appliance',
    file: '/equipment/firewall-appliance.png',
    width: 280,
    height: 201,
    displayWidth: 90,
    category: 'network',
  },
  {
    key: 'wireless-router',
    label: 'Router inalámbrico',
    file: '/equipment/wireless-router.png',
    width: 270,
    height: 201,
    displayWidth: 78,
    category: 'network',
  },
  {
    key: 'patch-panel',
    label: 'Patch panel',
    file: '/equipment/patch-panel.png',
    width: 291,
    height: 78,
    displayWidth: 96,
    category: 'network',
  },
  {
    key: 'power-distribution-unit',
    label: 'PDU / regleta rack',
    file: '/equipment/power-distribution-unit.png',
    width: 299,
    height: 98,
    displayWidth: 90,
    category: 'network',
  },
  {
    key: 'access-point-ceiling',
    label: 'AP de techo',
    file: '/equipment/access-point-ceiling.png',
    width: 223,
    height: 175,
    displayWidth: 74,
    category: 'wireless',
  },
  {
    key: 'access-point-wall',
    label: 'AP de pared',
    file: '/equipment/access-point-wall.png',
    width: 185,
    height: 174,
    displayWidth: 60,
    category: 'wireless',
  },
  {
    key: 'access-point-directional',
    label: 'AP direccional / exterior',
    file: '/equipment/access-point-directional.png',
    width: 162,
    height: 217,
    displayWidth: 52,
    category: 'wireless',
  },
  {
    key: 'wireless-bridge-outdoor',
    label: 'Bridge outdoor',
    file: '/equipment/wireless-bridge-outdoor.png',
    width: 133,
    height: 241,
    displayWidth: 42,
    category: 'wireless',
  },
  {
    key: 'camera-dome',
    label: 'Cámara domo',
    file: '/equipment/camera-dome.png',
    width: 175,
    height: 155,
    displayWidth: 44,
    category: 'cctv',
  },
  {
    key: 'camera-bullet',
    label: 'Cámara bullet',
    file: '/equipment/camera-bullet.png',
    width: 221,
    height: 143,
    displayWidth: 56,
    category: 'cctv',
  },
  {
    key: 'camera-ptz',
    label: 'Cámara PTZ',
    file: '/equipment/camera-ptz.png',
    width: 184,
    height: 197,
    displayWidth: 46,
    category: 'cctv',
  },
  {
    key: 'server-rack-tower',
    label: 'Rack de servidores',
    file: '/equipment/server-rack-tower.png',
    width: 305,
    height: 212,
    displayWidth: 96,
    category: 'server',
  },
  {
    key: 'server-rack-slim',
    label: 'Servidor torre / rack',
    file: '/equipment/server-rack-slim.png',
    width: 145,
    height: 211,
    displayWidth: 52,
    category: 'server',
  },
  {
    key: 'storage-array-1u',
    label: 'Storage array 1U',
    file: '/equipment/storage-array-1u.png',
    width: 359,
    height: 147,
    displayWidth: 118,
    category: 'server',
  },
  {
    key: 'disk-array-rack',
    label: 'Disk array / NVR',
    file: '/equipment/disk-array-rack.png',
    width: 328,
    height: 106,
    displayWidth: 104,
    category: 'server',
  },
  {
    key: 'nas-storage',
    label: 'NAS',
    file: '/equipment/nas-storage.png',
    width: 211,
    height: 177,
    displayWidth: 66,
    category: 'server',
  },
  {
    key: 'desktop-pc',
    label: 'PC de escritorio',
    file: '/equipment/desktop-pc.png',
    width: 302,
    height: 207,
    displayWidth: 88,
    category: 'endpoint',
  },
  {
    key: 'laptop',
    label: 'Notebook',
    file: '/equipment/laptop.png',
    width: 228,
    height: 169,
    displayWidth: 68,
    category: 'endpoint',
  },
  {
    key: 'mini-pc',
    label: 'Mini PC / controlador',
    file: '/equipment/mini-pc.png',
    width: 136,
    height: 171,
    displayWidth: 38,
    category: 'endpoint',
  },
  {
    key: 'touchscreen-terminal',
    label: 'Terminal / dispositivo genérico',
    file: '/equipment/touchscreen-terminal.png',
    width: 190,
    height: 193,
    displayWidth: 46,
    category: 'endpoint',
  },
  {
    key: 'printer-multifunction',
    label: 'Impresora multifunción',
    file: '/equipment/printer-multifunction.png',
    width: 225,
    height: 208,
    displayWidth: 68,
    category: 'printer',
  },
  {
    key: 'printer-label',
    label: 'Impresora de etiquetas',
    file: '/equipment/printer-label.png',
    width: 209,
    height: 190,
    displayWidth: 54,
    category: 'printer',
  },
  {
    key: 'printer-receipt',
    label: 'Impresora de tickets',
    file: '/equipment/printer-receipt.png',
    width: 202,
    height: 177,
    displayWidth: 50,
    category: 'printer',
  },
  {
    key: 'ups-tower',
    label: 'UPS',
    file: '/equipment/ups-tower.png',
    width: 141,
    height: 183,
    displayWidth: 40,
    category: 'power',
  },
  {
    key: 'internet-globe',
    label: 'Internet / WAN',
    file: '/equipment/internet-globe.png',
    width: 180,
    height: 154,
    displayWidth: 78,
    category: 'cloud',
  },
  {
    key: 'cloud-network',
    label: 'Nube',
    file: '/equipment/cloud-network.png',
    width: 163,
    height: 124,
    displayWidth: 80,
    category: 'cloud',
  },
  {
    key: 'ethernet-cable-blue',
    label: 'Cable Ethernet',
    file: '/equipment/ethernet-cable-blue.png',
    width: 187,
    height: 159,
    displayWidth: 56,
    category: 'cable',
  },
  {
    key: 'fiber-cable-yellow',
    label: 'Cable de fibra',
    file: '/equipment/fiber-cable-yellow.png',
    width: 197,
    height: 160,
    displayWidth: 56,
    category: 'cable',
  },
];

const SPRITE_BY_KEY = new Map(TOPOLOGY_SPRITES.map((sprite) => [sprite.key, sprite]));

const CATEGORY_ORDER: TopologySpriteCategory[] = [
  'rack',
  'network',
  'wireless',
  'cctv',
  'server',
  'endpoint',
  'printer',
  'power',
  'cloud',
  'cable',
];

export const TOPOLOGY_SPRITE_GROUPS = CATEGORY_ORDER.map((category) => ({
  category,
  label: TOPOLOGY_SPRITE_CATEGORY_LABEL[category],
  items: TOPOLOGY_SPRITES.filter((sprite) => sprite.category === category),
}));

const FALLBACK_SPRITE = SPRITE_BY_KEY.get('mini-pc') ?? TOPOLOGY_SPRITES[0];

export function getSpriteByKey(key: string | null | undefined): TopologySprite | null {
  if (!key) return null;
  return SPRITE_BY_KEY.get(key) ?? null;
}

type SpriteNode = Pick<
  TopologyNode,
  'type' | 'role' | 'label' | 'sublabel' | 'modelName' | 'spriteKey'
>;

function pick(key: string): TopologySprite {
  return SPRITE_BY_KEY.get(key) ?? FALLBACK_SPRITE;
}

const TYPE_DEFAULT_SPRITE: Partial<Record<DeviceType, string>> = {
  server: 'server-rack-slim',
  esxi: 'server-rack-tower',
  pserver: 'server-rack-tower',
  storage: 'storage-array-1u',
  switch: 'switch-24-port',
  firewall: 'firewall-appliance',
  border: 'firewall-appliance',
  router: 'wireless-router',
  ap: 'access-point-ceiling',
  access_point: 'access-point-wall',
  camera: 'camera-dome',
  afip_camera: 'camera-bullet',
  dvx: 'disk-array-rack',
  pc: 'desktop-pc',
  printer: 'printer-multifunction',
  ups: 'ups-tower',
  pdu: 'power-distribution-unit',
  cloud: 'cloud-network',
  link: 'ethernet-cable-blue',
  sensor: 'mini-pc',
  controller: 'mini-pc',
  cooling: 'server-rack-slim',
  clock: 'touchscreen-terminal',
  turnstile: 'touchscreen-terminal',
  scale: 'touchscreen-terminal',
  datalogic: 'touchscreen-terminal',
  prod_device: 'touchscreen-terminal',
  rack: 'rack-network-cabinet',
};

/**
 * Resuelve el sprite de un nodo:
 * 1. override manual guardado en el nodo (spriteKey)
 * 2. heurística por tipo + nombre/modelo (core, NAS, domo, bullet, etc.)
 * 3. default por tipo
 */
export function resolveNodeSprite(node: SpriteNode): TopologySprite {
  const explicit = getSpriteByKey(node.spriteKey);
  if (explicit) return explicit;

  const haystack = `${node.label} ${node.sublabel} ${node.modelName ?? ''}`.toLowerCase();
  const has = (pattern: RegExp) => pattern.test(haystack);

  switch (node.type) {
    case 'switch':
      return pick(
        node.role === 'core' || has(/core|n[uú]cleo|distribuci/) ? 'switch-48-port' : 'switch-24-port'
      );
    case 'server':
      return pick(
        has(/esxi|vmware|cl[uú]ster|cluster|virtual|hipervisor/) ? 'server-rack-tower' : 'server-rack-slim'
      );
    case 'storage':
      if (has(/\bnas\b|nas-/)) return pick('nas-storage');
      if (has(/disco|disk|raid|san\b/)) return pick('disk-array-rack');
      return pick('storage-array-1u');
    case 'camera':
      if (has(/bullet|bala/)) return pick('camera-bullet');
      if (has(/ptz|m[oó]vil|exterior/)) return pick('camera-ptz');
      return pick('camera-dome');
    case 'afip_camera':
      return pick('camera-bullet');
    case 'ap':
    case 'access_point':
      if (has(/pared|wall/)) return pick('access-point-wall');
      if (has(/direcc|exterior|outdoor|bridge|puente/)) return pick('access-point-directional');
      return pick('access-point-ceiling');
    case 'printer':
      if (has(/etiqueta|label/)) return pick('printer-label');
      if (has(/ticket|recibo|receipt/)) return pick('printer-receipt');
      return pick('printer-multifunction');
    case 'pc':
      if (has(/notebook|laptop|port[aá]til/)) return pick('laptop');
      if (has(/mini/)) return pick('mini-pc');
      return pick('desktop-pc');
    case 'cloud':
      if (has(/internet|wan|isp|salida/)) return pick('internet-globe');
      return pick('cloud-network');
    case 'link':
      if (has(/fibra|fiber/)) return pick('fiber-cable-yellow');
      return pick('ethernet-cable-blue');
    case 'dvx':
      return pick('disk-array-rack');
    case 'pdu':
      return pick('power-distribution-unit');
    case 'ups':
      return pick('ups-tower');
    case 'firewall':
    case 'border':
      return pick('firewall-appliance');
    case 'router':
      return pick('wireless-router');
    case 'rack':
      if (has(/mural|pared|wall|12u|9u/)) return pick('rack-wall-mount');
      if (has(/abierto|2 postes|open/)) return pick('rack-open-frame');
      if (has(/42u|datacenter|servidor/)) return pick('rack-datacenter-42u');
      return pick('rack-network-cabinet');
    default: {
      const fallbackKey = TYPE_DEFAULT_SPRITE[node.type];
      return fallbackKey ? pick(fallbackKey) : FALLBACK_SPRITE;
    }
  }
}
