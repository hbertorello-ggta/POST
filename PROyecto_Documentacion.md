# POST — Portal de Soporte Técnico

Portal de monitoreo de sitios (plantas, molinos, distribuidoras) conectado a Zabbix.

## Tabla de Contenidos
- [Arquitectura del Sistema](#arquitectura-del-sistema)
- [Tecnologías Utilizadas](#tecnologías-utilizadas)
- [Estructura del Proyecto](#estructura-del-proyecto)
- [Backend (Node.js/Fastify)](#backend-nodejsfastify)
- [Frontend (React 19 + TypeScript)](#frontend-react-19---typescript)
- [Base de Datos (PostgreSQL)](#base-de-datos-postgresql)
- [Integración con Zabbix](#integración-con-zabbix)
- [API Endpoints](#api-endpoints)
- [Modelos de Datos](#modelos-de-datos)
- [Clasificación de Dispositivos](#clasificación-de-dispositivos)
- [Configuración](#configuración)
- [Scripts Disponibles](#scripts-disponibles)
- [Roadmap](#roadmap)

---

## Arquitectura del Sistema

```
┌─────────────────────────────────────────────────────────────────┐
│                        3-TIERRA ARQUITECTURA                     │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌─────────────────┐     ┌─────────────────┐                   │
│  │   Web UI (Vite) │◄───►│   API (Fastify) │◄───►┌─────────────┐ │
│  │ React 19 TS     │     │ Node.js         │     │ PostgreSQL  │ │
│  └─────────────────┘     └─────────────────┘     └─────────────┘ │
│                                   │                     │        │
│                                   ▼                     ▼        │
│                            ┌─────────────────┐                   │
│                            │   Zabbix API    │                   │
│                            │ Bearer Token    │                   │
│                            │ Read-only       │                   │
│                            └─────────────────┘                   │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### Diagrama de Flujo de Datos

```
Zabbix API ◄──► Zabbix Client ──► API Endpoints ──► Frontend
     │                               │                    │
     │  host.get, item.get           │  /api/hosts        │  Estado por sitio
     │  host.getTags                 │  /api/sites        │  Topología de red
     │  history.get                  │  /api/health       │  Métricas en tiempo real
     ▼                                ▼                   ▼
 Datos en tiempo real              Cache 30s          UI React con hooks
```

---

## Tecnologías Utilizadas

### Frontend
- **React 19** - Biblioteca de UI
- **TypeScript** - Tipado estático
- **Vite** - Bundler y servidor de desarrollo
- **Tailwind CSS** - Framework de estilos
- **Framer Motion** - Animaciones
- **Recharts** - Gráficos
- **@xyflow/react** - Topología de red
- **Zustand** - Gestión de estado
- **TanStack Query** - Cacheo y sincronización de datos
- **Lucide React** - Iconos
- **@radix-ui/react-*** - Componentes UI accesibles

### Backend
- **Node.js** - Runtime
- **Fastify** - Framework web
- **PostgreSQL** - Base de datos
- **pg** - Driver PostgreSQL

### Herramientas
- **ESLint** - Linting
- **Prettier** - Formateo
- **Concurrently** - Scripts paralelos

---

## Estructura del Proyecto

```
POST-main/
├── package.json                    # Definición de dependencias y scripts
├── README.md                       # Documentación del proyecto
├── tsconfig.json                   # Configuración de TypeScript
├── tsconfig.node.json              # Configuración TS para Node
├── vite.config.ts                  # Configuración de Vite
├── tailwind.config.js              # Configuración de Tailwind CSS
├── postcss.config.js               # Configuración de PostCSS
├── .env                            # Variables de entorno (DB, Zabbix)
├── .env.example                    # Template de variables de entorno
│
├── public/                         # Archivos estáticos
│   └── index.html                  # Template HTML principal
│
├── src/                            # Código fuente del frontend
│   ├── main.tsx                    # Punto de entrada React
│   ├── App.tsx                     # Componente principal
│   ├── index.css                   # Estilos globales
│   │
│   ├── types/                      # Definiciones de tipos
│   │   └── monitoring.ts           # Tipos: Site, Device, Telemetry, etc.
│   │
│   ├── data/                       # Datos
│   │   └── mockData.ts             # Datos simulados (Stage 0)
│   │
│   ├── lib/                        # Utilidades y librerías
│   │   ├── constants.ts            # Constantes de UI
│   │   ├── utils.ts                # Funciones utilitarias
│   │   ├── motion.ts               # Variantes de Framer Motion
│   │   ├── rng.ts                  # RNG determinístico para mock data
│   │   ├── audio.ts                # Sintetizador Web Audio API
│   │   └── data.ts                 # Generador de métricas
│   │
│   ├── components/                 # Componentes React
│   │   ├── layout/
│   │   │   ├── Navbar.tsx          # Barra de navegación
│   │   │   └── Breadcrumbs.tsx     # Navegación jerárquica
│   │   │
│   │   ├── overview/
│   │   │   └── OverviewView.tsx    # Vista principal del dashboard
│   │   │
│   │   ├── site/
│   │   │   └── SiteDetailView.tsx  # Detalles de sitio
│   │   │
│   │   ├── topology/
│   │   │   └── NetworkTopologyView.tsx # Topología interactiva
│   │   │
│   │   ├── device/
│   │   │   └── DeviceDetailModal.tsx # Modal de detalles de dispositivo
│   │   │
│   │   ├── common/
│   │   │   ├── StatusBadge.tsx     # Indicador de estado
│   │   │   └── DeviceIcon.tsx      # Iconos por tipo de dispositivo
│   │   │
│   │   ├── global/
│   │   │   └── GlobalAreaView.tsx  # Vista global por área funcional
│   │   │
│   │   ├── floating/
│   │   │   └── FloatingWindowManager.tsx # Ventanas flotantes
│   │   │
│   │   └── incident/
│   │       └── IncidentCorrelationDrawer.tsx # Análisis de incidencias
│   │
│   └── utils/
│       └── monitoringLogic.ts      # Lógica de monitoreo
│
├── server/                         # Código del backend
│   ├── index.js                    # Servidor Fastify principal
│   ├── config.js                   # Cargador de configuración
│   ├── db.js                       # Abstracción de PostgreSQL
│   ├── zabbix.js                   # Cliente API Zabbix con cache
│   ├── classify.js                 # Clasificación de dispositivos por tags
│   ├── migrate.js                  # Ejecutador de migraciones
│   ├── classify.test.js            # Tests unitarios de clasificación
│   │
│   └── migrations/                 # Migraciones de base de datos
│       ├── 001_init.sql            # Tablas: sites, user_sites, user_settings
│       ├── 002_seed_sites.sql      # Sede de prueba (CAP, MER, REC, etc.)
│       ├── 003_categories_and_host_config.sql # Categorías y reglas
│       └── 004_fix_access_point_tag.sql # Corrección de tag AP
│
└── node_modules/                   # Dependencias
```

---

## Backend (Node.js/Fastify)

### Servidor Principal (`server/index.js`)

**Puertos:**
- Frontend: `3000`
- API Backend: `4000`

**Características:**
- Fastify 5.x como framework
- CORS habilitado
- Body parser para JSON
- Endpoints REST API
- Logging estructurado con Pino

### Cliente Zabbix (`server/zabbix.js`)

**Características principales:**
- Token Bearer Authentication
- Cache de 30 segundos (TTL)
- Solo métodos de lectura permitidos:
  - `host.get`
  - `hostgroup.get`
  - `item.get`
  - `history.get`
  - `trend.get`
  - `host.getTags`
- Validación opcional de certificados (`ZABBIX_VALIDATE_CERTS`)

### Clasificador (`server/classify.js`)

**Funciones principales:**
```javascript
classify(tags, rules)    // Clasifica dispositivo según tags
matchesCondition(tag, condition) // Evalúa si un tag cumple condición
validateRules(rules)     // Valida estructura de reglas
```

**Prioridad de categorías:**
- Número más bajo = Mayor prioridad
- Categorías definidas en `categories` table

### Migraciones

| Archivo | Descripción |
|---------|-------------|
| 001_init.sql | Creación de tablas base (sites, user_sites, user_settings) |
| 002_seed_sites.sql | Inserción de 23 sitios de prueba |
| 003_categories_and_host_config.sql | 7 categorías con reglas de tags |
| 004_fix_access_point_tag.sql | Corrección tag "access point" |

---

## Frontend (React 19 + TypeScript)

### Punto de Entrada (`src/main.tsx`)

```tsx
// React 19 con MotionConfig
createRoot(document.getElementById('base')),
  <MotionConfig
    reducedMotion="user"
    visualDuration={0.2}
  />
```

### Gestión de Estado

**Zustand** - Estado global:
- User settings
- Site selection
- View modes (overview, site detail, incident)
- Modal/drawer states

**TanStack Query** - Cacheo de datos:
- Fetch de hosts, items, history
- Stale time configurado
- Refetch automático

### Componentes Principales

#### Navbar (`src/components/layout/Navbar.tsx`)
- Búsqueda de dispositivos
- Selector de sitio/área
- Indicadores de incidentes
- Toggle de perfil
- Reloj con zona horaria

#### Breadcrumbs (`src/components/layout/Breadcrumbs.tsx`)
- Navegación jerárquica: Overview → Global Area → Site → Area → Category → Device
- Iconos de Lucide
- Navegación clickable por segmento

#### OverviewView (`src/components/overview/OverviewView.tsx`)
- Dashboard con cards de sitios
- Estadísticas globales
- Estados por sitio (Normal/Advertencia/Crítico)

#### SiteDetailView (`src/components/site/SiteDetailView.tsx`)
- Lista de dispositivos por sitio
- Filtros por categoría
- Estado de salud de dispositivos

#### NetworkTopologyView (`src/components/topology/NetworkTopologyView.tsx`)
- Gráfico interactivo con XYFlow
- Pan/zoom con mouse wheel
- Nodos arrastrables
- Conexiones dinámicas

#### DeviceDetailModal (`src/components/device/DeviceDetailModal.tsx`)
- Modal responsive
- Gráfico de métricas con Recharts
- Historial de telemetry
- Botón "Abrir análisis completo"

#### StatusBadge (`src/components/common/StatusBadge.tsx`)
Componentes de estado con colores:
- **Normal** (verde): `status-ok`
- **Advertencia** (ámbar): `status-warn`
- **Crítico** (rojo): `status-crit`
- **Sin Información** (gris): `status-unknown`

#### FloatingWindowManager (`src/components/floating/FloatingWindowManager.tsx`)
Ventanas flotantes:
- Draggable con header
- Minimizar/Maximizar
- Selector de período (1h, 6h, 24h, 7d)
- Métricas por tipo: CPU, Load, Ping

#### IncidentCorrelationDrawer (`src/components/incident/IncidentCorrelationDrawer.tsx`)
Análisis de raíz:
- Pestaña "Correlation" - Visualización de correlaciones
- Pestaña "All Events" - Lista completa
- Correlación de apagones con telemetry UPS

---

## Base de Datos (PostgreSQL)

### Esquema Principal

#### Tabla `sites`
```sql
CREATE TABLE sites (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100),
  code VARCHAR(10),
  criticality VARCHAR(20), -- 'productive' | 'support'
  status VARCHAR(20),        -- 'normal' | 'warning' | 'critical'
  region VARCHAR(50)
);
```

#### Tabla `device_categories`
```sql
CREATE TABLE device_categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(50),
  priority INTEGER,          -- Lower = Higher priority
  tag_pattern VARCHAR(100)
);
```

#### Tabla `user_sites`
```sql
CREATE TABLE user_sites (
  user_id INTEGER,
  site_id INTEGER,
  role VARCHAR(20)            -- 'viewer' | 'admin'
);
```

#### Tabla `user_settings`
```sql
CREATE TABLE user_settings (
  user_id INTEGER PRIMARY KEY,
  preferences JSONB
);
```

---

## Integración con Zabbix

### Configuración (`.env`)

```env
ZABBIX_URL=https://zabbix.example.com
ZABBIX_TOKEN=your_bearer_token
ZABBIX_VALIDATE_CERTS=false
ZABBIX_TIMEOUT_MS=30000
```

### Tags Soportados

| Tag | Categoría | Ejemplo |
|-----|-----------|---------|
| `sitio:CODE` | Site identification | `sitio:CAP`, `sitio:REC` |
| `network+switch` | Switch de red | - |
| `firewall` | Firewall | - |
| `ups` | UPS | - |
| `servidor:windows` | Servidor Windows | - |
| `servidor:vmware` | Servidor VMware | - |
| `access point` | Punto de acceso | - |

### Mapeo de Criticality

| Zabbix | Español |
|--------|---------|
| `productive` | Productivo |
| `support` | Apoyo |

---

## API Endpoints

### GET `/api/health`
**Descripción:** Health check del servidor

**Respuesta:**
```json
{
  "status": "ok",
  "timestamp": "2024-01-15T10:00:00Z"
}
```

### GET `/api/sites`
**Descripción:** Lista de sitios con statu

**Respuesta:**
```json
[
  {
    "id": 1,
    "name": "Central Avex",
    "code": "CAP",
    "criticality": "productive",
    "status": "normal",
    "region": "Buenos Aires"
  }
]
```

### GET `/api/hosts`
**Descripción:** Lista de hosts con filtros

**Query Params:**
- `siteId` (opcional): Filtrar por sitio
- `category` (opcional): Filtrar por categoría

**Respuesta:**
```json
[
  {
    "hostid": "10101",
    "host": "FW-001",
    "status": 0,
    "availability": "100%",
    "lastAccess": "2024-01-15T09:55:00Z",
    "tags": ["sitio:CAP", "firewall"],
    "category": "firewall"
  }
]
```

### GET `/api/host-config`
**Descripción:** Configuración de host para el usuario actual

**Respuesta:**
```json
{
  "userId": 1,
  "sites": [1, 2, 3],
  "preferences": {
    "theme": "dark",
    "alerts": true
  }
}
```

---

## Modelos de Datos

### Tipos TypeScript (`src/types/monitoring.ts`)

#### Site
```typescript
type Site = {
  id: string;
  name: string;
  code: string;
  criticality: 'productive' | 'support';
  status: 'normal' | 'warning' | 'critical';
  region: string;
  areas: Area[];
  devices: Device[];
};
```

#### Device
```typescript
type Device = {
  id: string;
  hostId: string;
  name: string;
  type: DeviceType;
  status: Status;
  availability: number;  // Percentage
  lastAccess: string;      // ISO date
  category: string;        // firewall, server, ups, switch, etc.
  tags: string[];
  metrics: Metrics;
};
```

#### DeviceType
```typescript
type DeviceType = 
  | 'server' 
  | 'firewall' 
  | 'switch' 
  | 'ups' 
  | 'access-point' 
  | 'router' 
  | 'esxi'
  | 'unknown';
```

#### Status
```typescript
type Status = 'normal' | 'warning' | 'critical' | 'unknown';
```

#### FloatingWindow
```typescript
type FloatingWindow = {
  id: string;
  deviceId: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  minimized: boolean;
  period: '1h' | '6h' | '24h' | '7d';
  metricType: 'cpu' | 'load' | 'ping';
};
```

---

## Clasificación de Dispositivos

### Reglas de Clasificación (`server/classify.js`)

Los dispositivos se clasifican por tags con prioridad numérica (menor = mayor prioridad):

| Prioridad | Categoría | Tags coincidentes |
|-----------|-----------|-------------------|
| 1 | firewall | `firewall` |
| 2 | ups | `ups` |
| 3 | switch | `network+switch`, `switch` |
| 4 | server | `servidor:*` |
| 5 | esxi | `esxi` |
| 6 | access-point | `access point` |
| 7 | router | `router` |

### Ejemplo de Regla
```javascript
{
  priority: 1,
  name: 'firewall',
  match: 'firewall'
}
```

---

## Configuración

### Variables de Entorno (`.env`)

| Variable | Descripción | Ejemplo |
|----------|-------------|---------|
| `PORT` | Puerto del servidor API | `4000` |
| `DATABASE_URL` | URL de conexión PostgreSQL | `postgres://user:pass@host:5432/db` |
| `ZABBIX_URL` | URL del servidor Zabbix | `https://zabbix.example.com` |
| `ZABBIX_TOKEN` | Token de autenticación | `Bearer token123...` |
| `ZABBIX_VALIDATE_CERTS` | Validar certificado SSL | `true` / `false` |
| `ZABBIX_TIMEOUT_MS` | Timeout de requests | `30000` |

---

## Scripts Disponibles

| Script | Descripción |
|--------|-------------|
| `pnpm run dev` | Iniciar frontend (Vite, puerto 3000) |
| `pnpm run build` | Build de producción |
| `pnpm run preview` | Preview del build |
| `pnpm run server` | Iniciar backend (Fastify, puerto 4000) |
| `pnpm run server:dev` | Backend con hot-reload |
| `pnpm run dev:all` | Iniciar frontend y backend simultáneamente |
| `pnpm run db:migrate` | Ejecutar migraciones de base de datos |
| `pnpm run test` | Ejecutar tests (11 tests de clasificación) |
| `pnpm run lint` | Ejecutar ESLint |
| `pnpm run format` | Formatear código con Prettier |

---

## Roadmap

### ✅ Completado (Stage 0)
- [x] Interfaz con datos simulados
- [x] Dashboard de sitios
- [x] Topología de red interactiva
- [x] Modal de detalles de dispositivo
- [x] Ventanas flotantes
- [x] Sistema de incidentes

### 🚧 En Desarrollo
- [ ] Backend (API propia) + PostgreSQL
- [ ] Integración real con Zabbix
- [ ] Configuración por usuario

### 🔜 Próximas Etapas
- [ ] Configuración de usuarios (SSO/AD)
- [ ] Topología editable con guardado LLDP
- [ ] Personalización de temas
- [ ] Análisis predictivo

---

## Notas Importantes

1. **Usuario por defecto:** `default` hasta implementar SSO/AD
2. **Estado actual:** Stage 0 - datos simulados en `src/data/mockData.ts`
3. **Idioma:** UI completamente en español
4. **Autenticación:** Token Bearer para Zabbix (solo lectura)
5. **Cache:** Zabbix API cachea 30 segundos

---

## Créditos

- Diseñado para monitoreo de infraestructuras críticas
- UI con enfoque en experiencia técnica (dark theme, glassmorphism)
- Basado en patrones modernos de React 19 y Fastify