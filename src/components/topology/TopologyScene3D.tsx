import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { TopologyLink, TopologyNode } from '../../types/monitoring';
import { LinkLiveEvaluation } from '../../lib/topologyStorage';
import { TopologyHardwareNode3D } from './TopologyHardware3D';

export const WORLD_SCALE = 48;
export const WORLD_CENTER_X = 480;
export const WORLD_CENTER_Y = 340;

export function nodeToWorld(node: Pick<TopologyNode, 'x' | 'y'>): [number, number, number] {
  return [
    (node.x - WORLD_CENTER_X) / WORLD_SCALE,
    0,
    (node.y - WORLD_CENTER_Y) / WORLD_SCALE,
  ];
}

export function worldToNode(wx: number, wz: number): { x: number; y: number } {
  return {
    x: Math.round(wx * WORLD_SCALE + WORLD_CENTER_X),
    y: Math.round(wz * WORLD_SCALE + WORLD_CENTER_Y),
  };
}

export interface ScreenPos {
  x: number;
  y: number;
  visible: boolean;
}

export interface TopologySceneHandle {
  rotateLeft: () => void;
  rotateRight: () => void;
  tiltUp: () => void;
  tiltDown: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetCamera: () => void;
}

interface Link3DProps {
  link: TopologyLink;
  sourcePos: [number, number, number];
  targetPos: [number, number, number];
  evalState: LinkLiveEvaluation;
  isSelected: boolean;
  isHovered: boolean;
  onHoverChange: (linkId: string | null) => void;
  onSelect: (linkId: string) => void;
}

/**
 * Línea 3D con glow estilo neón y pulso luminoso viajero cuando el dato asignado es > 0.
 * - error -> rojo (#ef4444)
 * - activo (> 0) -> azul/cyan luminoso + luz viajando de punta a punta
 * - inactivo (0) -> azul/cyan luminoso estático como la imagen
 */
const TopologyLink3D: React.FC<Link3DProps> = ({
  link,
  sourcePos,
  targetPos,
  evalState,
  isSelected,
  isHovered,
  onHoverChange,
  onSelect,
}) => {
  const pulse1Ref = useRef<THREE.Group>(null);
  const pulse2Ref = useRef<THREE.Group>(null);

  const curve = useMemo(() => {
    const start = new THREE.Vector3(sourcePos[0], 0.08, sourcePos[2]);
    const end = new THREE.Vector3(targetPos[0], 0.08, targetPos[2]);
    const dx = end.x - start.x;
    const dz = end.z - start.z;

    // Crea un codo suave cerca del punto medio si hay distancia lateral y vertical apreciable
    if (Math.abs(dx) > 1.2 && Math.abs(dz) > 1.2) {
      const midZ = start.z + dz * 0.48;
      const p1 = new THREE.Vector3(start.x + dx * 0.15, 0.08, midZ);
      const p2 = new THREE.Vector3(end.x - dx * 0.12, 0.08, midZ + dz * 0.12);
      return new THREE.CatmullRomCurve3([start, p1, p2, end], false, 'catmullrom', 0.25);
    }

    const mid = start.clone().lerp(end, 0.5);
    return new THREE.CatmullRomCurve3([start, mid, end]);
  }, [sourcePos, targetPos]);

  const { coreGeo, glowGeo, hitGeo } = useMemo(() => {
    const segments = 36;
    return {
      coreGeo: new THREE.TubeGeometry(curve, segments, isSelected || isHovered ? 0.042 : 0.028, 8, false),
      glowGeo: new THREE.TubeGeometry(curve, segments, isSelected || isHovered ? 0.11 : 0.075, 8, false),
      hitGeo: new THREE.TubeGeometry(curve, 20, 0.3, 6, false),
    };
  }, [curve, isSelected, isHovered]);

  useEffect(() => {
    return () => {
      coreGeo.dispose();
      glowGeo.dispose();
      hitGeo.dispose();
    };
  }, [coreGeo, glowGeo, hitGeo]);

  // Velocidad del pulso según magnitud del tráfico si > 0
  const speedFactor = useMemo(() => {
    if (evalState.visualState !== 'active') return 0;
    const bps = evalState.bpsEquivalent;
    if (bps >= 500_000_000) return 0.55;
    if (bps >= 50_000_000) return 0.42;
    return 0.3;
  }, [evalState.visualState, evalState.bpsEquivalent]);

  const progressRef = useRef(Math.random());
  const tmpVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    if (evalState.visualState !== 'active') return;
    progressRef.current = (progressRef.current + delta * speedFactor) % 1;
    const t1 = progressRef.current;
    const t2 = (t1 + 0.5) % 1;

    if (pulse1Ref.current) {
      curve.getPointAt(t1, tmpVec);
      pulse1Ref.current.position.copy(tmpVec);
    }
    if (pulse2Ref.current) {
      curve.getPointAt(t2, tmpVec);
      pulse2Ref.current.position.copy(tmpVec);
    }
  });

  const isError = evalState.visualState === 'error';
  const coreColor = isError
    ? '#ff4d6d'
    : isSelected || isHovered
    ? '#bae6fd'
    : '#7dd3fc';
  const glowColor = isError ? '#ef4444' : '#0ea5e9';

  return (
    <group>
      {/* Tubo invisible amplio para hover/click cómodo */}
      <mesh
        geometry={hitGeo}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHoverChange(link.id);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onHoverChange(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(link.id);
        }}
      >
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Halo exterior luminoso */}
      <mesh geometry={glowGeo}>
        <meshBasicMaterial
          color={glowColor}
          transparent
          opacity={isError ? 0.42 : isSelected || isHovered ? 0.52 : 0.28}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Núcleo brillante de la línea */}
      <mesh geometry={coreGeo}>
        <meshStandardMaterial
          color={coreColor}
          emissive={isError ? '#ef4444' : '#38bdf8'}
          emissiveIntensity={isError ? 1.85 : isSelected || isHovered ? 2.2 : 1.45}
          roughness={0.2}
        />
      </mesh>

      {/* Animación de luz viajando de una punta a otra (solo si valor > 0) */}
      {evalState.visualState === 'active' && (
        <>
          <group ref={pulse1Ref}>
            <mesh>
              <sphereGeometry args={[0.11, 14, 14]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.24, 14, 14]} />
              <meshBasicMaterial
                color="#38bdf8"
                transparent
                opacity={0.55}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </group>

          <group ref={pulse2Ref}>
            <mesh>
              <sphereGeometry args={[0.095, 14, 14]} />
              <meshBasicMaterial color="#e0f2fe" />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.21, 14, 14]} />
              <meshBasicMaterial
                color="#0ea5e9"
                transparent
                opacity={0.45}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </group>
        </>
      )}
    </group>
  );
};

interface SceneInnerProps {
  nodes: TopologyNode[];
  links: TopologyLink[];
  linkEvalMap: Record<string, LinkLiveEvaluation>;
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
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onZoomPercentChange: (pct: number) => void;
  onProjectPositions: (
    nodeScreens: Record<string, ScreenPos>,
    linkScreens: Record<string, ScreenPos>
  ) => void;
  controlsApiRef: React.MutableRefObject<TopologySceneHandle | null>;
}

// Vista cenital por defecto: cámara casi perpendicular al plano, con un
// pequeño desplazamiento en Z para evitar la singularidad del lookAt.
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0.35);
const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 28, DEFAULT_TARGET.z + 0.12);
const DEFAULT_DISTANCE = DEFAULT_CAMERA_POS.distanceTo(DEFAULT_TARGET);
const MIN_CAMERA_DISTANCE = 8;
const MAX_CAMERA_DISTANCE = 55;
const MIN_POLAR_ANGLE = 0.001; // 0 = mirando exactamente desde arriba
const MAX_POLAR_ANGLE = Math.PI / 2.15;
const ROTATE_STEP = Math.PI / 12; // 15° por clic
const TILT_STEP = 0.12; // ~7° por clic

const SceneInner: React.FC<SceneInnerProps> = ({
  nodes,
  links,
  linkEvalMap,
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
  onMoveNode,
  onZoomPercentChange,
  onProjectPositions,
  controlsApiRef,
}) => {
  const { camera, size, gl } = useThree();
  const orbitRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const dragOffsetRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const floorPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndcVec = useMemo(() => new THREE.Vector2(), []);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);

  // Expone rotación, angulación, zoom y reset hacia el panel flotante.
  // La cámara se mueve por coordenadas esféricas alrededor del target.
  useEffect(() => {
    const applySpherical = (mutate: (spherical: THREE.Spherical) => void) => {
      const ctrl = orbitRef.current;
      if (!ctrl) return;
      const offset = camera.position.clone().sub(ctrl.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      mutate(spherical);
      spherical.radius = THREE.MathUtils.clamp(
        spherical.radius,
        MIN_CAMERA_DISTANCE,
        MAX_CAMERA_DISTANCE
      );
      spherical.phi = THREE.MathUtils.clamp(
        spherical.phi,
        MIN_POLAR_ANGLE,
        MAX_POLAR_ANGLE
      );
      offset.setFromSpherical(spherical);
      camera.position.copy(ctrl.target).add(offset);
      ctrl.update();
    };

    const scaleDistance = (factor: number) => {
      applySpherical((spherical) => {
        spherical.radius *= factor;
      });
    };

    controlsApiRef.current = {
      rotateLeft: () =>
        applySpherical((spherical) => {
          spherical.theta -= ROTATE_STEP;
        }),
      rotateRight: () =>
        applySpherical((spherical) => {
          spherical.theta += ROTATE_STEP;
        }),
      tiltUp: () =>
        applySpherical((spherical) => {
          spherical.phi -= TILT_STEP;
        }),
      tiltDown: () =>
        applySpherical((spherical) => {
          spherical.phi += TILT_STEP;
        }),
      zoomIn: () => scaleDistance(0.85),
      zoomOut: () => scaleDistance(1.18),
      resetCamera: () => {
        const ctrl = orbitRef.current;
        if (!ctrl) return;
        camera.position.copy(DEFAULT_CAMERA_POS);
        ctrl.target.copy(DEFAULT_TARGET);
        ctrl.update();
      },
    };
  }, [camera, controlsApiRef]);

  // Manejo global de arrastre de nodo en el plano Y = 0
  useEffect(() => {
    if (!draggingNodeId) return;

    const handlePointerMove = (ev: PointerEvent) => {
      const rect = gl.domElement.getBoundingClientRect();
      ndcVec.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndcVec.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndcVec, camera);
      if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
        const nextWorldX = THREE.MathUtils.clamp(hitPoint.x - dragOffsetRef.current.x, -16, 16);
        const nextWorldZ = THREE.MathUtils.clamp(hitPoint.z - dragOffsetRef.current.z, -12, 12);
        const coords = worldToNode(nextWorldX, nextWorldZ);
        onMoveNode(draggingNodeId, coords.x, coords.y);
      }
    };

    const handlePointerUp = () => {
      setDraggingNodeId(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [draggingNodeId, gl.domElement, camera, floorPlane, hitPoint, ndcVec, raycaster, onMoveNode]);

  const lastZoomReportedRef = useRef<number>(100);
  const projVec = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const ctrl = orbitRef.current;
    if (ctrl) {
      const dist = camera.position.distanceTo(ctrl.target);
      const pct = Math.round((DEFAULT_DISTANCE / Math.max(1, dist)) * 100);
      if (Math.abs(pct - lastZoomReportedRef.current) >= 2) {
        lastZoomReportedRef.current = pct;
        onZoomPercentChange(pct);
      }
    }

    const nodeScreens: Record<string, ScreenPos> = {};
    for (const node of nodes) {
      const [wx, , wz] = nodeToWorld(node);
      // Ancla justo delante/debajo del pedestal para la píldora de etiqueta y flechita
      projVec.set(wx, 0.06, wz + 0.96);
      projVec.project(camera);
      nodeScreens[node.id] = {
        x: (projVec.x * 0.5 + 0.5) * size.width,
        y: (-projVec.y * 0.5 + 0.5) * size.height,
        visible: projVec.z < 1,
      };
    }

    const linkScreens: Record<string, ScreenPos> = {};
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    for (const link of links) {
      const s = nodeMap.get(link.sourceNodeId);
      const t = nodeMap.get(link.targetNodeId);
      if (!s || !t) continue;
      const [sx, , sz] = nodeToWorld(s);
      const [tx, , tz] = nodeToWorld(t);
      projVec.set((sx + tx) / 2, 0.25, (sz + tz) / 2);
      projVec.project(camera);
      linkScreens[link.id] = {
        x: (projVec.x * 0.5 + 0.5) * size.width,
        y: (-projVec.y * 0.5 + 0.5) * size.height,
        visible: projVec.z < 1,
      };
    }

    onProjectPositions(nodeScreens, linkScreens);
  });

  const nodeWorldMap = useMemo(() => {
    const m = new Map<string, [number, number, number]>();
    for (const n of nodes) m.set(n.id, nodeToWorld(n));
    return m;
  }, [nodes]);

  return (
    <>
      <color attach="background" args={['#040918']} />
      <fog attach="fog" args={['#040918', 22, 48]} />

      {/* Iluminación de estudio para hardware 3D */}
      <ambientLight intensity={0.75} color="#93c5fd" />
      <directionalLight
        position={[10, 18, 12]}
        intensity={1.65}
        color="#f8fafc"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-12, 10, -8]} intensity={0.7} color="#38bdf8" />
      <pointLight position={[0, 7, 2]} intensity={0.9} color="#3b82f6" distance={26} />

      {/* Piso oscuro atmosférico + grilla sutil */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.02, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelectNode(null);
          onSelectLink(null);
        }}
      >
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial color="#050d21" metalness={0.55} roughness={0.65} />
      </mesh>
      <gridHelper args={[56, 42, '#1e3a8a', '#0c1a38']} position={[0, 0.002, 0]} />

      {/* Conexiones 3D entre nodos */}
      {links.map((link) => {
        const sPos = nodeWorldMap.get(link.sourceNodeId);
        const tPos = nodeWorldMap.get(link.targetNodeId);
        if (!sPos || !tPos) return null;
        const evalState = linkEvalMap[link.id] ?? {
          visualState: 'idle',
          displayValue: '0 bps',
          numericValue: 0,
          bpsEquivalent: 0,
          itemName: null,
        };
        return (
          <TopologyLink3D
            key={link.id}
            link={link}
            sourcePos={sPos}
            targetPos={tPos}
            evalState={evalState}
            isSelected={selectedLinkId === link.id}
            isHovered={hoveredLinkId === link.id}
            onHoverChange={onHoverLink}
            onSelect={(id) => {
              onSelectLink(id);
              onSelectNode(null);
            }}
          />
        );
      })}

      {/* Nodos 3D de Hardware */}
      {nodes.map((node) => {
        const pos = nodeWorldMap.get(node.id) ?? [0, 0, 0];
        return (
          <TopologyHardwareNode3D
            key={node.id}
            node={node}
            position={pos}
            isSelected={selectedNodeId === node.id}
            isHovered={hoveredNodeId === node.id}
            isConnectTarget={connectTargetNodeId === node.id}
            onPointerOver={(e) => {
              e.stopPropagation();
              onHoverNode(node.id);
            }}
            onPointerOut={(e) => {
              e.stopPropagation();
              onHoverNode(null);
            }}
            onPointerDown={(e) => {
              if (!isConfigMode || isConnectingArrow) return;
              e.stopPropagation();
              if (e.point) {
                dragOffsetRef.current.set(e.point.x - pos[0], 0, e.point.z - pos[2]);
              } else {
                dragOffsetRef.current.set(0, 0, 0);
              }
              setDraggingNodeId(node.id);
              onSelectNode(node.id);
              onSelectLink(null);
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectNode(node.id);
              onSelectLink(null);
            }}
          />
        );
      })}

      <OrbitControls
        ref={orbitRef}
        enabled={!draggingNodeId && !isConnectingArrow}
        enableDamping
        enableRotate={false}
        enablePan={false}
        enableZoom={false}
        dampingFactor={0.08}
        minDistance={MIN_CAMERA_DISTANCE}
        maxDistance={MAX_CAMERA_DISTANCE}
        maxPolarAngle={MAX_POLAR_ANGLE}
        minPolarAngle={MIN_POLAR_ANGLE}
        target={[DEFAULT_TARGET.x, DEFAULT_TARGET.y, DEFAULT_TARGET.z]}
      />
    </>
  );
};

export interface TopologyScene3DProps {
  nodes: TopologyNode[];
  links: TopologyLink[];
  linkEvalMap: Record<string, LinkLiveEvaluation>;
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
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onZoomPercentChange: (pct: number) => void;
  onProjectPositions: (
    nodeScreens: Record<string, ScreenPos>,
    linkScreens: Record<string, ScreenPos>
  ) => void;
}

export const TopologyScene3D = forwardRef<TopologySceneHandle, TopologyScene3DProps>(
  (props, ref) => {
    const controlsApiRef = useRef<TopologySceneHandle | null>(null);

    useImperativeHandle(ref, () => ({
      rotateLeft: () => controlsApiRef.current?.rotateLeft(),
      rotateRight: () => controlsApiRef.current?.rotateRight(),
      tiltUp: () => controlsApiRef.current?.tiltUp(),
      tiltDown: () => controlsApiRef.current?.tiltDown(),
      zoomIn: () => controlsApiRef.current?.zoomIn(),
      zoomOut: () => controlsApiRef.current?.zoomOut(),
      resetCamera: () => controlsApiRef.current?.resetCamera(),
    }));

    return (
      <div className="relative w-full h-full">
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{
            position: [DEFAULT_CAMERA_POS.x, DEFAULT_CAMERA_POS.y, DEFAULT_CAMERA_POS.z],
            fov: 38,
            near: 0.1,
            far: 120,
          }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
        >
          <SceneInner {...props} controlsApiRef={controlsApiRef} />
        </Canvas>
      </div>
    );
  }
);

TopologyScene3D.displayName = 'TopologyScene3D';
