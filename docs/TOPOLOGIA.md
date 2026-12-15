# Topología de red — implementación

Estado actual de la vista de topología. Complementa la sección "Topología de red — detalle"
de `docs/CONTEXTO.md` (que describe el comportamiento deseado).

## Archivos

| Archivo | Rol |
| --- | --- |
| `src/components/topology/NetworkTopologyView.tsx` | Vista, estado de nodos/enlaces, modos, persistencia, inspector, botones Ordenar/Reset |
| `src/components/topology/TopologyIsometricScene.tsx` | Escena 2.5D, proyección a pantalla, pan/zoom, arrastre de nodos |
| `src/components/topology/TopologyConfirmModals.tsx` | Modales de confirmación (Ordenar amarillo / Reset rojo con sonido) |
| `src/lib/topologyLayout.ts` | `computeTopDownLayout`: layout jerárquico Top-Down sin superposición |
| `src/lib/topologyStorage.ts` | Persistencia por sitio: localStorage + API remota, merge de estado vivo |
| `src/lib/topologyAssets.ts` | Sprites de equipos y `resolveNodeSprite()` |

## Modos y persistencia

- **Visualizar** (por defecto) y **Configurar** (`isConfigMode`).
- En Configurar los cambios son **borrador**: nada se persiste hasta pulsar
  **Guardar modificaciones**. **Cancelar modificaciones** restaura el snapshot guardado.
- Fuera de Configurar hay **autoguardado**: `localStorage` inmediato y API remota con
  debounce de 1200 ms (`persistTopology`).
- Cada sitio guarda su topología por separado: clave local
  `post-site-topology-v1-<CODIGO>` y registro remoto por sitio.
- Al montar la vista se hidrata primero lo local y luego lo remoto (si `persisted`).
- **Reset** (modal rojo) limpia local y remoto y reconstruye la topología inicial del sitio.

## Ordenar (layout)

- El layout **solo se ejecuta al confirmar** el modal amarillo ("Ordenar" → "Sí, ordenar").
  No hay auto-ordenamiento al cargar, hidratar ni al mover nodos.
- `computeTopDownLayout(nodes, links)`: niveles por BFS, padre principal por nodo,
  `subtreeWidth` en post-order y X centrada por bloques en pre-order. Constantes:
  `NODE_WIDTH = 140`, `X_GAP = 160`, `Y_SPACING = 220`, `BASE_X = 480`, `BASE_Y = 60`.
- Al confirmar se aplican las posiciones, se persiste (o queda borrador en Configurar) y se
  reencuadra la cámara (`resetCamera`).

## Arrastre de nodos

- Actualiza las coordenadas `(x, y)` exactas del nodo; en Configurar marca cambios pendientes.
- El arrastre usa **listeners en `window`** (`pointermove` / `pointerup` / `pointercancel`),
  no `setPointerCapture`: la captura se pierde cuando React reordena el DOM (los nodos se
  ordenan por `y`) y el puntero quedaba "tomado".
- **El arrastre no toca estado de React.** En cada frame `NodeSprite` escribe
  `left/top/zIndex` del sprite por DOM, `TopologyLinkLayer.applyNodeDrag()` reescribe el `d`
  de los paths que tocan el nodo y el contenedor traslada la etiqueta. La posición se
  confirma una sola vez en `pointerup` (`onMove`), así el inspector, la lista de equipos y
  el resto del árbol no se re-renderizan mientras se mueve.
- Persistencia con debounce (320 ms) + flush en `onMoveEnd`; el guardado ya no corre por
  píxel.
- **Área de arrastre dinámica**: bbox de todos los nodos + 900 px de margen por lado. Crece
  al arrastrar hacia afuera, así no queda limitada al lienzo base de 960×640.
- `MIN_ZOOM = 0.2` para poder alejar la cámara en layouts manuales amplios.

## Conexión desde la flecha inferior

- Cada nodo muestra una flecha en Configurar: `pointerdown` inicia `connectingFromId` y una
  línea SVG sigue al cursor hasta soltar sobre otro nodo.
- Las coordenadas del cursor se toman del **contenedor de la escena** (`sceneSurfaceRef`),
  que es el mismo espacio que el overlay SVG y las posiciones proyectadas. **No** usar el
  contenedor raíz con el header: desfasa la punta de la línea.
- La línea y el punto se actualizan directo en el DOM (`connectLineRef` / `connectDotRef`)
  agrupados con `requestAnimationFrame`; React solo re-renderiza cuando cambia el nodo
  objetivo. Evita re-renders en cada píxel de movimiento.
- Al soltar: valida duplicados, crea el enlace manual (`isManual: true`,
  `discoveryProtocol: 'Manual'`), lo persiste y lo selecciona.

## Proyección y overlays

- `onProjectPositions` entrega `ScreenPos` relativas al contenedor de la escena. Las
  etiquetas/píldoras de nodos y tooltips se posicionan por DOM directo para 60 fps sin
  re-renders.
- **Regla**: los overlays de la escena deben usar como referencia el contenedor de la escena,
  nunca un ancestro que incluya la barra superior.

## Etiquetas, zoom y nombres largos

- Los nombres siguen siendo los de Zabbix (fuente de verdad). Para el plano se usa
  `shortLabel` (opcional, editable en "Editar Nodo") o `deriveShortLabel()` de
  `src/lib/topologyLabels.ts`: quita prefijo de equipo/modelo y código de sitio.
  `SwCisco2960-AXF-OficinaSistemas` -> `OficinaSistemas`.
- Nivel de detalle por zoom relativo al encaje (`zoomPercent`):
  - `< 60 %`: solo equipos importantes (core/border/firewall/router) y hover/selección.
  - `60–114 %`: alias corto para todos.
  - `>= 115 %`: alias corto + sublabel (modelo o IP).
- El ancla de la etiqueta se calcula en píxeles de pantalla (10 px bajo el equipo), no en
  coordenadas del mundo. En el borde inferior se dibuja arriba del equipo.
- Anticolisión: `applyLabelLayout` estima el ancho, recorta contra los bordes y oculta la
  etiqueta de menor prioridad cuando dos cajas se pisan (selección > hover > crítico >
  warn > core > resto). Se recalcula en cada frame de pan/zoom por DOM directo.

## Estado de ítems y ping

- `icmpping` / `agent.ping`: `0` = falla (rojo), `1` = responde.
  `icmppingsec <= 0` también es falla. Antes un host caído quedaba en verde.
- El resto de ítems solo falla con valor vacío, error o `state = 1`; un `0` es un valor
  válido (CPU, tráfico, etc.).

## Bugs corregidos

1. **Punta de la línea de conexión desfasada del puntero**: se calculaba contra el
   contenedor raíz (incluye header ~9.5 rem). Corregido con `sceneSurfaceRef`.
2. **Conexión poco fluida**: `setState` en cada `pointermove` re-renderizaba la vista
   completa. Corregido con refs + DOM directo + `requestAnimationFrame`.
3. **Arrastre de nodo que "quedaba tomado" al mover rápido**: `setPointerCapture` sobre un
   div que React reordena. Corregido con listeners en `window`.
4. **Poco espacio de arrastre tras Ordenar**: `clamp` fijo a 960×640. Corregido con área
   dinámica (bbox + margen).

## Pendiente

- Datos reales de Zabbix y armado automático por LLDP.
- Nube de Internet y proveedores (ISP).
- Múltiples enlaces entre el mismo par de nodos.
