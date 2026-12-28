import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { TopologyLink, TopologyNode } from '../../types/monitoring';
import { LinkLiveEvaluation } from '../../lib/topologyStorage';
import { NodeHealth, NodeHealthTone } from '../../lib/topologyNodeHealth';
import { resolveNodeSprite, TopologySprite } from '../../lib/topologyAssets';
import { assetUrl } from '../../lib/api';

export interface ScreenPos {
  x: number;
  y: number;
  visible: boolean;
  /** true cuando la etiqueta se dibuja arriba del equipo (borde inferior). */
  above?: boolean;
}

export interface TopologySceneHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fitToView: () => void;
  resetCamera: () => void;
}

export interface TopologyIsometricSceneProps {
  nodes: TopologyNode[];
  links: TopologyLink[];
  linkEvalMap: Record<string, LinkLiveEvaluation>;
  nodeHealthMap: Record<string, NodeHealth>;
  isConfigMode: boolean;
  selectedNodeId: string | null;
  selectedLinkId: string | null;
  hoveredNodeId: string | null;
  hoveredLinkId: string | null;
  connectTargetNodeId: string | null;
  isConnectingArrow: boolean;
  onHoverNode: (nodeId: string | null) => void;
  onHoverLink: (linkId: string | null) => void;
  onSelectNode: (nodeId: string | null) => void;
  onSelectLink: (linkId: string | null) => void;
  onOpenRack?: (nodeId: string) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  /** Se dispara al soltar el arrastre, para persistir una sola vez. */
  onMoveEnd?: () => void;
  /**
   * Frame de arrastre sin pasar por el estado de React: la escena ya movió el
   * sprite y los enlaces; acá la vista acompaña la etiqueta del nodo.
   * Delta en coordenadas de mundo + zoom actual (para pasarlo a píxeles).
   */
  onNodeDragFrame?: (nodeId: string, dxWorld: number, dyWorld: number, zoom: number) => void;
  onZoomPercentChange: (pct: number) => void;
  onProjectPositions: (
    nodeScreens: Record<string, ScreenPos>,
    linkScreens: Record<string, ScreenPos>
  ) => void;
}

const WORLD_WIDTH = 960;
const WORLD_HEIGHT = 640;
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.6;
/** Separación en píxeles de pantalla entre el equipo y su etiqueta. */
const LABEL_GAP_PX = 10;

const TONE_RGB: Record<NodeHealthTone, string> = {
  ok: '16, 185, 129',
  warn: '245, 158, 11',
  crit: '244, 63, 94',
  neutral: '148, 163, 184',
};

interface Transform {
  zoom: number;
  x: number;
  y: number;
}

interface LinkGeometry {
  d: string;
  midX: number;
  midY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function buildLinkGeometry(
  a: { x: number; y: number },
  b: { x: number; y: number }
): LinkGeometry {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy) || 1;
  const bend = Math.min(72, Math.max(14, distance * 0.16));
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2 - bend;
  return {
    d: `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`,
    midX: 0.25 * a.x + 0.5 * cx + 0.25 * b.x,
    midY: 0.25 * a.y + 0.5 * cy + 0.25 * b.y,
  };
}

interface NodeSpriteProps {
  node: TopologyNode;
  sprite: TopologySprite;
  tone: NodeHealthTone;
  isSelected: boolean;
  isHovered: boolean;
  isConnectTarget: boolean;
  isConfigMode: boolean;
  /** El zoom vive en un ref: cambiarlo no debe re-renderizar cada sprite. */
  zoomRef: React.MutableRefObject<number>;
  dragBounds: { minX: number; minY: number; maxX: number; maxY: number };
  onHover: (id: string | null) => void;
  onSelectNode: (id: string | null) => void;
  onSelectLink: (id: string | null) => void;
  onOpenRack?: (id: string) => void;
  onMove: (nodeId: string, x: number, y: number) => void;
  onMoveEnd?: () => void;
  onDragFrame?: (nodeId: string, dxWorld: number, dyWorld: number, zoom: number) => void;
}

const NodeSprite = React.memo(function NodeSprite({
  node,
  sprite,
  tone,
  isSelected,
  isHovered,
  isConnectTarget,
  isConfigMode,
  zoomRef,
  dragBounds,
  onHover,
  onSelectNode,
  onSelectLink,
  onOpenRack,
  onMove,
  onMoveEnd,
  onDragFrame,
}: NodeSpriteProps) {
  const rgb = TONE_RGB[tone];
  const strength = tone === 'neutral' ? 0.42 : 1;
  const glowWidth = Math.max(74, sprite.displayWidth * 1.85);
  const shadowWidth = Math.max(30, sprite.displayWidth * 0.82);

  const rootRef = useRef<HTMLDivElement>(null);
  // Posicion viva del arrastre. Se aplica al DOM en cada frame y se re-aplica
  // tras cada render (useLayoutEffect) para que un re-render con estado viejo
  // no devuelva el sprite a una posicion anterior.
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    const pos = dragRef.current;
    if (!el || !pos) return;
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y}px`;
    el.style.zIndex = String(20 + Math.round(pos.y));
  });

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    onSelectNode(node.id);
    onSelectLink(null);
    if (!isConfigMode) return;
    if (event.button !== 0) return;
    event.preventDefault();

    // Arrastre con listeners en window: no depende de pointer capture, así que
    // sobrevive al re-render/re-ordenamiento por Y y a soltar el mouse fuera
    // del nodo (causa del "click que queda tomado" al mover rápido).
    //
    // El arrastre NO toca el estado de React: mueve el sprite y los enlaces por
    // DOM y recién al soltar propaga la posición final. Antes, cada emisión a
    // 16 Hz re-renderizaba toda la vista (~20 ms en dev) y el arrastre se
    // sentía trabado.
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const startNodeX = node.x;
    const startNodeY = node.y;
    const zoomAtStart = Math.max(0.01, zoomRef.current);
    let rafId: number | null = null;
    let pending: PointerEvent | null = null;

    const applyMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / zoomAtStart;
      const dy = (ev.clientY - startY) / zoomAtStart;
      const nx = Math.round(clamp(startNodeX + dx, dragBounds.minX, dragBounds.maxX));
      const ny = Math.round(clamp(startNodeY + dy, dragBounds.minY, dragBounds.maxY));
      if (nx === dragRef.current?.x && ny === dragRef.current?.y) return;
      dragRef.current = { x: nx, y: ny };
      const el = rootRef.current;
      if (el) {
        el.style.left = `${nx}px`;
        el.style.top = `${ny}px`;
        el.style.zIndex = String(20 + Math.round(ny));
      }
      onDragFrame?.(node.id, nx - startNodeX, ny - startNodeY, zoomAtStart);
    };

    const onWindowMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      pending = ev;
      if (rafId == null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          const next = pending;
          pending = null;
          if (next) applyMove(next);
        });
      }
    };

    function cleanup() {
      if (rafId != null) cancelAnimationFrame(rafId);
      rafId = null;
      pending = null;
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
    }

    function onWindowUp(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      // Aplica la última posición aunque el frame esté pendiente, para que el
      // nodo quede exactamente donde se soltó.
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      const last = pending;
      pending = null;
      if (last) applyMove(last);
      cleanup();
      const pos = dragRef.current;
      dragRef.current = null;
      if (pos) onMove(node.id, pos.x, pos.y);
      onMoveEnd?.();
    }

    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowUp);
  };

  return (
    <div
      ref={rootRef}
      className="topo-node"
      style={{
        left: node.x,
        top: node.y,
        zIndex: 20 + Math.round(node.y),
        cursor: isConfigMode ? 'grab' : 'pointer',
        touchAction: isConfigMode ? 'none' : undefined,
      }}
      title={`${node.label} · ${node.ip}`}
      onPointerDown={handlePointerDown}
      onDoubleClick={(e) => {
        if (node.kind === 'rack' || node.type === 'rack') {
          e.stopPropagation();
          onOpenRack?.(node.id);
        }
      }}
      onPointerEnter={() => onHover(node.id)}
      onPointerLeave={() => onHover(null)}
    >
      {/* Halo amplio, muy suave, que se difumina en el fondo */}
      <div
        className="topo-node-glow"
        style={{
          width: glowWidth * 1.55,
          height: glowWidth * 0.95,
          transform: 'translate(-50%, 26%)',
          opacity: 0.55 * strength,
          background: `radial-gradient(ellipse at center, rgba(${rgb}, 0.32) 0%, rgba(${rgb}, 0.12) 46%, transparent 74%)`,
          filter: `blur(${Math.max(10, glowWidth * 0.09)}px)`,
        }}
      />
      {/* Halo cercano, más definido */}
      <div
        className="topo-node-glow"
        style={{
          width: glowWidth,
          height: glowWidth * 0.62,
          transform: 'translate(-50%, 30%)',
          opacity: 0.95 * strength,
          background: `radial-gradient(ellipse at center, rgba(${rgb}, 0.62) 0%, rgba(${rgb}, 0.3) 42%, rgba(${rgb}, 0.08) 68%, transparent 82%)`,
          filter: `blur(${Math.max(5, glowWidth * 0.04)}px)`,
        }}
      />
      {/* Sombra elíptica de contacto con el piso */}
      <div
        className="topo-node-shadow"
        style={{ width: shadowWidth, height: Math.max(12, shadowWidth * 0.26) }}
      />
      {(isSelected || isConnectTarget) && (
        <div
          className="topo-node-ring"
          style={{
            width: Math.max(56, sprite.displayWidth * 0.94),
            height: Math.max(20, sprite.displayWidth * 0.3),
            borderColor: isConnectTarget ? 'var(--status-warn-text)' : 'var(--accent-primary)',
            boxShadow: `0 0 22px ${
              isConnectTarget ? 'var(--status-warn-border)' : 'var(--accent-glow)'
            }`,
          }}
        />
      )}
      <img
        src={assetUrl(sprite.file)}
        alt=""
        draggable={false}
        style={{
          width: sprite.displayWidth,
          height: 'auto',
          transform: isHovered || isSelected ? 'translateY(-2px) scale(1.035)' : undefined,
          filter: isSelected
            ? 'drop-shadow(0 0 12px var(--accent-glow)) brightness(1.06)'
            : isHovered
            ? 'brightness(1.08) drop-shadow(0 8px 14px rgba(0, 0, 0, 0.35))'
            : 'drop-shadow(0 8px 12px rgba(0, 0, 0, 0.28))',
          transition: 'transform 160ms ease, filter 160ms ease',
        }}
      />
    </div>
  );
});

interface TopologyLinkLayerProps {
  links: TopologyLink[];
  nodeMap: Map<string, TopologyNode>;
  linkEvalMap: Record<string, LinkLiveEvaluation>;
  selectedLinkId: string | null;
  hoveredLinkId: string | null;
  onHoverLink: (id: string | null) => void;
  onSelectLink: (id: string | null) => void;
  onSelectNode: (id: string | null) => void;
}

/** Seguimiento del nodo arrastrado sin re-renderizar React. */
export interface TopologyLinkLayerHandle {
  applyNodeDrag: (nodeId: string, x: number, y: number) => void;
}

/**
 * Capa de conexiones SVG. Memoizada: durante zoom/paneo no se re-crean los
 * ~6 elementos por enlace en cada frame.
 */
const TopologyLinkLayer = React.memo(
  forwardRef<TopologyLinkLayerHandle, TopologyLinkLayerProps>(function TopologyLinkLayer(
    {
      links,
      nodeMap,
      linkEvalMap,
      selectedLinkId,
      hoveredLinkId,
      onHoverLink,
      onSelectLink,
      onSelectNode,
    },
    ref
  ) {
    const svgRef = useRef<SVGSVGElement>(null);
    const linksRef = useRef(links);
    linksRef.current = links;
    const nodeMapRef = useRef(nodeMap);
    nodeMapRef.current = nodeMap;

    useImperativeHandle(
      ref,
      () => ({
        // Reescribe el `d` de los enlaces que tocan el nodo arrastrado. Se llama
        // en cada frame del arrastre, sin pasar por el estado de React.
        applyNodeDrag(nodeId, x, y) {
          const svg = svgRef.current;
          if (!svg) return;
          const map = nodeMapRef.current;
          for (const link of linksRef.current) {
            if (link.sourceNodeId !== nodeId && link.targetNodeId !== nodeId) continue;
            const source = map.get(link.sourceNodeId);
            const target = map.get(link.targetNodeId);
            if (!source || !target) continue;
            const geometry = buildLinkGeometry(
              link.sourceNodeId === nodeId ? { x, y } : source,
              link.targetNodeId === nodeId ? { x, y } : target
            );
            const group = svg.querySelector(`g[data-link-id="${link.id}"]`);
            group?.querySelectorAll('path').forEach((path) => path.setAttribute('d', geometry.d));
          }
        },
      }),
      []
    );

    return (
      <svg
        ref={svgRef}
        className="absolute left-0 top-0 overflow-visible"
        width={WORLD_WIDTH}
        height={WORLD_HEIGHT}
        viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
        style={{ zIndex: 0 }}
        aria-hidden
      >
        {links.map((link) => {
          const source = nodeMap.get(link.sourceNodeId);
          const target = nodeMap.get(link.targetNodeId);
          if (!source || !target) return null;

          const evaluation = linkEvalMap[link.id];
          const visualState = evaluation?.visualState ?? 'idle';
          const isError = visualState === 'error';
          const isActive = visualState === 'active';
          const isSelected = selectedLinkId === link.id;
          const isHovered = hoveredLinkId === link.id;
          const geometry = buildLinkGeometry(source, target);

          const coreColor = isError
            ? 'var(--status-crit-text)'
            : isSelected || isHovered
            ? 'var(--text-primary)'
            : isActive
            ? 'var(--topo-link)'
            : 'var(--topo-link-idle)';
          const glowColor = isError ? 'var(--status-crit-text)' : 'var(--topo-link)';
          const coreWidth = isSelected || isHovered ? 3.4 : isActive ? 2.6 : 2.1;
          const glowOpacity = isError ? 0.5 : isSelected || isHovered ? 0.55 : 0.34;

          return (
            <g
              key={link.id}
              data-link-id={link.id}
              onPointerDown={(event) => event.stopPropagation()}
              onPointerEnter={() => onHoverLink(link.id)}
              onPointerLeave={() => onHoverLink(null)}
              onClick={(event) => {
                event.stopPropagation();
                onSelectLink(link.id);
                onSelectNode(null);
              }}
            >
              <path
                d={geometry.d}
                fill="none"
                stroke="transparent"
                strokeWidth={18}
                style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
              />
              <path
                d={geometry.d}
                fill="none"
                stroke={glowColor}
                strokeWidth={isSelected || isHovered ? 14 : 11}
                strokeOpacity={glowOpacity * 0.32}
                strokeLinecap="round"
              />
              <path
                d={geometry.d}
                fill="none"
                stroke={glowColor}
                strokeWidth={isSelected || isHovered ? 7 : 5.5}
                strokeOpacity={glowOpacity * 0.55}
                strokeLinecap="round"
              />
              <path
                d={geometry.d}
                fill="none"
                stroke={coreColor}
                strokeWidth={coreWidth}
                strokeOpacity={isActive || isError || isSelected || isHovered ? 1 : 0.72}
                strokeLinecap="round"
              />
              {isActive && (
                <path
                  d={geometry.d}
                  fill="none"
                  stroke="var(--topo-link-flow)"
                  strokeWidth={coreWidth + 0.8}
                  strokeDasharray="3 17"
                  strokeLinecap="round"
                  className="topo-link-flow"
                />
              )}
            </g>
          );
        })}
      </svg>
    );
  })
);
TopologyLinkLayer.displayName = 'TopologyLinkLayer';

export const TopologyIsometricScene = forwardRef<
  TopologySceneHandle,
  TopologyIsometricSceneProps
>((props, ref) => {
  const {
    nodes,
    links,
    linkEvalMap,
    nodeHealthMap,
    isConfigMode,
    selectedNodeId,
    selectedLinkId,
    hoveredNodeId,
    hoveredLinkId,
    connectTargetNodeId,
    isConnectingArrow,
    onHoverNode,
    onHoverLink,
    onSelectNode,
    onSelectLink,
    onOpenRack,
    onMoveNode,
    onMoveEnd,
    onNodeDragFrame,
    onZoomPercentChange,
    onProjectPositions,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [transform, setTransform] = useState<Transform>({ zoom: 1, x: 0, y: 0 });
  const [fitNonce, setFitNonce] = useState(0);

  const transformRef = useRef(transform);
  transformRef.current = transform;
  // Ref de zoom para los sprites: evita re-renderizarlos en cada tick de rueda.
  const zoomRef = useRef(transform.zoom);
  zoomRef.current = transform.zoom;
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const fitZoomRef = useRef(1);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const nodeMap = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);

  const linkLayerRef = useRef<TopologyLinkLayerHandle>(null);
  // Frame de arrastre: los enlaces siguen al nodo por DOM y la vista acompaña
  // la etiqueta. Nada de esto re-renderiza el árbol.
  const handleNodeDragFrame = useCallback(
    (nodeId: string, dxWorld: number, dyWorld: number, zoom: number) => {
      const node = nodesRef.current.find((n) => n.id === nodeId);
      if (!node) return;
      linkLayerRef.current?.applyNodeDrag(nodeId, node.x + dxWorld, node.y + dyWorld);
      onNodeDragFrame?.(nodeId, dxWorld, dyWorld, zoom);
    },
    [onNodeDragFrame]
  );

  // Área de arrastre: bbox de todos los nodos + margen amplio. Crece de forma
  // orgánica al mover nodos hacia afuera, evitando el límite fijo 960x640 que
  // dejaba "sin espacio" el ajuste manual después de Ordenar.
  const dragBounds = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x);
      maxY = Math.max(maxY, node.y);
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = WORLD_WIDTH;
      maxY = WORLD_HEIGHT;
    }
    const PAD = 900;
    return {
      minX: Math.min(minX, 0) - PAD,
      minY: Math.min(minY, 0) - PAD,
      maxX: Math.max(maxX, WORLD_WIDTH) + PAD,
      maxY: Math.max(maxY, WORLD_HEIGHT) + PAD,
    };
  }, [nodes]);

  const fitToView = useCallback(() => {
    const { width, height } = viewportRef.current;
    const currentNodes = nodesRef.current;
    if (width < 40 || height < 40) return;

    if (currentNodes.length === 0) {
      const zoom = 0.95;
      fitZoomRef.current = zoom;
      setTransform({ zoom, x: width / 2 - (WORLD_WIDTH / 2) * zoom, y: height / 2 - (WORLD_HEIGHT / 2) * zoom });
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of currentNodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x);
      maxY = Math.max(maxY, node.y);
    }

    const padX = 110;
    const padY = 100;
    const bboxWidth = Math.max(120, maxX - minX);
    const bboxHeight = Math.max(120, maxY - minY);
    const zoom = clamp(
      Math.min((width - padX * 2) / bboxWidth, (height - padY * 2) / bboxHeight),
      MIN_ZOOM,
      1.15
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    fitZoomRef.current = zoom;
    setTransform({
      zoom,
      x: width / 2 - centerX * zoom,
      y: height / 2 - centerY * zoom,
    });
  }, []);

  const zoomAt = useCallback((nextZoom: number, centerX: number, centerY: number) => {
    setTransform((current) => {
      const zoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      if (Math.abs(zoom - current.zoom) < 0.0001) return current;
      const ratio = zoom / current.zoom;
      return {
        zoom,
        x: centerX - (centerX - current.x) * ratio,
        y: centerY - (centerY - current.y) * ratio,
      };
    });
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => {
        const current = transformRef.current;
        const size = viewportRef.current;
        zoomAt(current.zoom * 1.25, size.width / 2, size.height / 2);
      },
      zoomOut: () => {
        const current = transformRef.current;
        const size = viewportRef.current;
        zoomAt(current.zoom / 1.25, size.width / 2, size.height / 2);
      },
      fitToView: () => setFitNonce((value) => value + 1),
      resetCamera: () => setFitNonce((value) => value + 1),
    }),
    [zoomAt]
  );

  // Medición del viewport
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setViewport({ width: rect.width, height: rect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Encaje inicial y en cada resize / pedido explícito
  useEffect(() => {
    if (viewport.width < 40 || viewport.height < 40) return;
    fitToView();
  }, [viewport.width, viewport.height, fitNonce, fitToView]);

  // Zoom con rueda, anclado al cursor
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      setTransform((current) => {
        const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
        const zoom = clamp(current.zoom * factor, MIN_ZOOM, MAX_ZOOM);
        if (Math.abs(zoom - current.zoom) < 0.0001) return current;
        const ratio = zoom / current.zoom;
        return {
          zoom,
          x: cursorX - (cursorX - current.x) * ratio,
          y: cursorY - (cursorY - current.y) * ratio,
        };
      });
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, []);

  // Reporta el zoom relativo al encaje (encaje = 100%).
  // Filtrado: solo avisa cuando cambia el escalón de detalle o cada 3 puntos,
  // así la rueda no re-renderiza toda la vista en cada tick.
  const lastZoomReportRef = useRef(100);
  useEffect(() => {
    const base = Math.max(0.01, fitZoomRef.current);
    const pct = Math.round((transform.zoom / base) * 100);
    const prev = lastZoomReportRef.current;
    if (pct === prev) return;
    const bucket = (v: number) => (v < 60 ? 'minimal' : v < 115 ? 'compact' : 'detailed');
    const crossesBucket = bucket(pct) !== bucket(prev);
    if (!crossesBucket && Math.abs(pct - prev) < 3) return;
    lastZoomReportRef.current = pct;
    onZoomPercentChange(pct);
  }, [transform.zoom, onZoomPercentChange]);

  // Proyecta nodos y enlaces a coordenadas de pantalla para las etiquetas y tooltips
  useEffect(() => {
    const nodeScreens: Record<string, ScreenPos> = {};
    for (const node of nodes) {
      const sprite = resolveNodeSprite(node);
      const spriteHeight = sprite.displayWidth * (sprite.height / sprite.width);
      const screenX = transform.x + node.x * transform.zoom;
      const screenBottomY = transform.y + node.y * transform.zoom;
      let labelY = screenBottomY + LABEL_GAP_PX;
      let above = false;
      // Cerca del borde inferior la etiqueta se dibuja arriba del equipo.
      if (viewport.height > 0 && labelY > viewport.height - 30) {
        labelY = screenBottomY - spriteHeight * transform.zoom - LABEL_GAP_PX;
        above = true;
      }
      nodeScreens[node.id] = {
        x: screenX,
        y: labelY,
        visible: true,
        above,
      };
    }

    const linkScreens: Record<string, ScreenPos> = {};
    for (const link of links) {
      const source = nodeMap.get(link.sourceNodeId);
      const target = nodeMap.get(link.targetNodeId);
      if (!source || !target) continue;
      const geometry = buildLinkGeometry(source, target);
      linkScreens[link.id] = {
        x: transform.x + geometry.midX * transform.zoom,
        y: transform.y + geometry.midY * transform.zoom,
        visible: true,
      };
    }

    onProjectPositions(nodeScreens, linkScreens);
  }, [nodes, links, nodeMap, transform, viewport, onProjectPositions]);

  const handleBackgroundPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    panRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: transformRef.current.x,
      originY: transformRef.current.y,
      moved: false,
    };
    setIsPanning(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleBackgroundPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    const dx = event.clientX - pan.startX;
    const dy = event.clientY - pan.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) pan.moved = true;
    setTransform((current) => ({ ...current, x: pan.originX + dx, y: pan.originY + dy }));
  };

  const handleBackgroundPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    const wasMoved = pan.moved;
    panRef.current = null;
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!wasMoved) {
      onSelectNode(null);
      onSelectLink(null);
    }
  };

  const sortedNodes = useMemo(
    () => [...nodes].sort((a, b) => a.y - b.y),
    [nodes]
  );

  const cellSize = Math.max(22, 46 * transform.zoom);
  const gridStyle: React.CSSProperties = {
    backgroundImage: [
      `repeating-linear-gradient(30deg, transparent 0 ${cellSize - 1}px, var(--topo-grid) ${
        cellSize - 1
      }px ${cellSize}px)`,
      `repeating-linear-gradient(-30deg, transparent 0 ${cellSize - 1}px, var(--topo-grid) ${
        cellSize - 1
      }px ${cellSize}px)`,
      `repeating-linear-gradient(30deg, transparent 0 ${cellSize * 4 - 1}px, var(--topo-grid-strong) ${
        cellSize * 4 - 1
      }px ${cellSize * 4}px)`,
      `repeating-linear-gradient(-30deg, transparent 0 ${cellSize * 4 - 1}px, var(--topo-grid-strong) ${
        cellSize * 4 - 1
      }px ${cellSize * 4}px)`,
    ].join(','),
    backgroundPosition: `${transform.x}px ${transform.y}px`,
  };

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-0 overflow-hidden topo-scene"
      style={{ cursor: isPanning ? 'grabbing' : 'grab' }}
      onPointerDown={handleBackgroundPointerDown}
      onPointerMove={handleBackgroundPointerMove}
      onPointerUp={handleBackgroundPointerUp}
      onPointerCancel={handleBackgroundPointerUp}
    >
      <div className="topo-grid" style={gridStyle} />
      <div
        className="topo-world"
        style={{
          transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.zoom})`,
        }}
      >
        <TopologyLinkLayer
          ref={linkLayerRef}
          links={links}
          nodeMap={nodeMap}
          linkEvalMap={linkEvalMap}
          selectedLinkId={selectedLinkId}
          hoveredLinkId={hoveredLinkId}
          onHoverLink={onHoverLink}
          onSelectLink={onSelectLink}
          onSelectNode={onSelectNode}
        />

        {sortedNodes.map((node) => (
          <NodeSprite
            key={node.id}
            node={node}
            sprite={resolveNodeSprite(node)}
            tone={nodeHealthMap[node.id]?.tone ?? 'neutral'}
            isSelected={selectedNodeId === node.id}
            isHovered={hoveredNodeId === node.id}
            isConnectTarget={connectTargetNodeId === node.id}
            isConfigMode={isConfigMode && !isConnectingArrow}
            zoomRef={zoomRef}
            dragBounds={dragBounds}
            onHover={onHoverNode}
            onSelectNode={onSelectNode}
            onSelectLink={onSelectLink}
            onOpenRack={onOpenRack}
            onMove={onMoveNode}
            onMoveEnd={onMoveEnd}
            onDragFrame={handleNodeDragFrame}
          />
        ))}
      </div>

      <div className="topo-vignette" />
    </div>
  );
});

TopologyIsometricScene.displayName = 'TopologyIsometricScene';
