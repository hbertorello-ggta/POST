import React, { useMemo, useRef } from 'react';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { DeviceType, OperationalStatus, TopologyNode } from '../../types/monitoring';

// Cache global de CanvasTextures para evitar recrear texturas en cada render
const textureCache = new Map<string, THREE.CanvasTexture>();

function getCachedTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const existing = textureCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

function getSwitchFaceplateTexture(isCore: boolean, status: OperationalStatus): THREE.CanvasTexture {
  const key = `switch-face-${isCore ? 'core' : 'acc'}-${status}`;
  return getCachedTexture(key, 1024, 256, (ctx, w, h) => {
    // Fondo metálico oscuro cepillado
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#24324a');
    grad.addColorStop(0.5, '#131d30');
    grad.addColorStop(1, '#0b1220');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Marco interior del panel de puertos
    ctx.fillStyle = '#070b14';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.fillRect(28, 28, w - 56, h - 56);
    ctx.strokeRect(28, 28, w - 56, h - 56);

    // LEDs de estado a la izquierda
    const ledColor =
      status === 'critical' ? '#ef4444' : status === 'warning' ? '#f59e0b' : '#22c55e';
    [70, 115, 160].forEach((ly, i) => {
      ctx.beginPath();
      ctx.arc(62, ly, 9, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? ledColor : i === 1 ? '#38bdf8' : '#22c55e';
      ctx.fill();
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
    });

    // Puertos RJ45 con pines dorados
    const cols = isCore ? 16 : 12;
    const rows = 2;
    const startX = 110;
    const portW = 36;
    const portH = 42;
    const gapX = isCore ? 43 : 56;
    const gapY = 66;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = startX + c * gapX;
        const py = 54 + r * gapY;

        // Carcasa del puerto
        ctx.fillStyle = '#020617';
        ctx.fillRect(px, py, portW, portH);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2;
        ctx.strokeRect(px, py, portW, portH);

        // Pines dorados
        ctx.fillStyle = '#f59e0b';
        for (let p = 0; p < 5; p++) {
          ctx.fillRect(px + 6 + p * 5, py + 8, 2.5, 12);
        }

        // LED superior de link
        const active = (c + r * 3) % 5 !== 0;
        ctx.fillStyle =
          status === 'critical' && r === 0 && c % 2 === 0
            ? '#ef4444'
            : active
            ? '#22c55e'
            : '#1e293b';
        ctx.fillRect(px + 4, py - 9, 10, 5);
      }
    }

    // Puertos SFP+ de fibra a la derecha
    const sfpStartX = w - 185;
    for (let s = 0; s < 4; s++) {
      const sx = sfpStartX + (s % 2) * 66;
      const sy = 54 + Math.floor(s / 2) * 66;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(sx, sy, 52, 42);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy, 52, 42);
      ctx.fillStyle = '#06b6d4';
      ctx.fillRect(sx + 10, sy + 12, 32, 18);
    }
  });
}

function getServerFrontTexture(accentHex = '#38bdf8'): THREE.CanvasTexture {
  return getCachedTexture(`server-front-${accentHex}`, 256, 512, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#1e293b');
    grad.addColorStop(1, '#0b1120');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Rejilla perforada de ventilación
    ctx.fillStyle = '#060a14';
    for (let y = 36; y < h - 90; y += 16) {
      for (let x = 24; x < w - 24; x += 18) {
        ctx.fillRect(x, y, 10, 8);
      }
    }

    // Franja vertical luminosa cyan
    ctx.fillStyle = accentHex;
    ctx.shadowColor = accentHex;
    ctx.shadowBlur = 16;
    ctx.fillRect(w / 2 - 6, 40, 12, h - 140);
    ctx.shadowBlur = 0;

    // Bahías inferiores con LEDs
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(22, h - 75, w - 44, 52);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, h - 75, w - 44, 52);

    [48, 86, 124].forEach((lx, i) => {
      ctx.beginPath();
      ctx.arc(lx, h - 49, 6, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#22c55e' : accentHex;
      ctx.fill();
    });
  });
}

function getFirewallBrickTexture(): THREE.CanvasTexture {
  return getCachedTexture('firewall-bricks', 512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#431407';
    ctx.fillRect(0, 0, w, h);

    const rows = 5;
    const cols = 4;
    const bh = h / rows;
    const bw = w / cols;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + offset + 5;
        const by = r * bh + 5;
        const grad = ctx.createLinearGradient(bx, by, bx, by + bh - 10);
        grad.addColorStop(0, '#fb923c');
        grad.addColorStop(0.35, '#ea580c');
        grad.addColorStop(1, '#9a3412');
        ctx.fillStyle = grad;
        ctx.fillRect(bx, by, bw - 10, bh - 10);

        // Brillo bisel superior del ladrillo
        ctx.fillStyle = 'rgba(255, 237, 213, 0.28)';
        ctx.fillRect(bx, by, bw - 10, 6);
      }
    }

    // Emblema central de llama blanca/naranja
    ctx.save();
    ctx.translate(w / 2, h / 2 + 12);
    ctx.shadowColor = '#fb923c';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#fff7ed';
    ctx.beginPath();
    ctx.moveTo(0, -68);
    ctx.bezierCurveTo(38, -22, 48, 12, 30, 42);
    ctx.bezierCurveTo(18, 60, -18, 60, -30, 42);
    ctx.bezierCurveTo(-48, 12, -38, -22, 0, -68);
    ctx.fill();

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.bezierCurveTo(18, 0, 20, 24, 10, 40);
    ctx.bezierCurveTo(4, 48, -4, 48, -10, 40);
    ctx.bezierCurveTo(-20, 24, -18, 0, 0, -24);
    ctx.fill();
    ctx.restore();
  });
}

function getGlobeTexture(): THREE.CanvasTexture {
  return getCachedTexture('globe-earth', 512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1d4ed8');
    grad.addColorStop(0.5, '#0284c7');
    grad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Continentes estilizados brillantes
    ctx.fillStyle = '#7dd3fc';
    const blobs = [
      [110, 95, 55, 36],
      [145, 165, 32, 48],
      [270, 82, 68, 34],
      [295, 145, 42, 45],
      [385, 95, 64, 42],
      [420, 180, 32, 24],
    ];
    blobs.forEach(([x, y, rx, ry]) => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0.25, 0, Math.PI * 2);
      ctx.fill();
    });

    // Líneas sutiles de longitud/latitud
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.3)';
    ctx.lineWidth = 1.5;
    for (let x = 32; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 32; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  });
}

function getRouterFrontTexture(): THREE.CanvasTexture {
  return getCachedTexture('router-front', 512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(28, 28, w - 56, h - 56);

    // 5 puertos LAN + WAN
    for (let i = 0; i < 5; i++) {
      const px = 54 + i * 74;
      ctx.fillStyle = '#020617';
      ctx.fillRect(px, 42, 46, 44);
      ctx.strokeStyle = i === 0 ? '#38bdf8' : '#475569';
      ctx.lineWidth = 3;
      ctx.strokeRect(px, 42, 46, 44);

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(px + 23, 33, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // LEDs de sistema
    [435, 456].forEach((lx, i) => {
      ctx.beginPath();
      ctx.arc(lx, h / 2, 6, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#22c55e' : '#38bdf8';
      ctx.fill();
    });
  });
}

function getMonitorScreenTexture(status: OperationalStatus): THREE.CanvasTexture {
  return getCachedTexture(`monitor-${status}`, 256, 160, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (status === 'critical') {
      grad.addColorStop(0, '#991b1b');
      grad.addColorStop(1, '#450a0a');
    } else {
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(0.6, '#0284c7');
      grad.addColorStop(1, '#1e3a8a');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Barras/ventanas UI simuladas
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(18, 22, w - 36, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(18, 52, w * 0.45, 76);
    ctx.fillRect(w * 0.54, 52, w * 0.38, 76);
  });
}

function getStatusAccent(status: OperationalStatus): string {
  if (status === 'critical') return '#ef4444';
  if (status === 'warning' || status === 'degraded' || status === 'high' || status === 'medium') {
    return '#f59e0b';
  }
  if (status === 'unknown') return '#64748b';
  return '#22d3ee';
}

interface PedestalProps {
  width: number;
  depth: number;
  status: OperationalStatus;
  isSelected: boolean;
  isHovered: boolean;
  isConnectTarget: boolean;
}

const HardwarePedestal: React.FC<PedestalProps> = ({
  width,
  depth,
  status,
  isSelected,
  isHovered,
  isConnectTarget,
}) => {
  const accent = isConnectTarget
    ? '#38bdf8'
    : isSelected
    ? '#22d3ee'
    : getStatusAccent(status);

  const emissiveIntensity = isConnectTarget ? 1.8 : isSelected ? 1.4 : isHovered ? 1.15 : 0.7;

  return (
    <group position={[0, 0.14, 0]}>
      {/* Base inferior oscura biselada */}
      <RoundedBox args={[width, 0.24, depth]} radius={0.09} smoothness={4} castShadow receiveShadow>
        <meshStandardMaterial color="#0f172a" metalness={0.78} roughness={0.28} />
      </RoundedBox>

      {/* Plataforma superior ligeramente más angosta */}
      <RoundedBox
        args={[width - 0.16, 0.12, depth - 0.16]}
        radius={0.05}
        smoothness={4}
        position={[0, 0.14, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#1b2842" metalness={0.68} roughness={0.26} />
      </RoundedBox>

      {/* Anillo luminoso perimetral */}
      <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[Math.min(width, depth) * 0.46, Math.min(width, depth) * 0.5, 48]} />
        <meshStandardMaterial
          color={accent}
          emissive={accent}
          emissiveIntensity={emissiveIntensity}
          transparent
          opacity={0.75}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Halo de luz proyectado en el piso */}
      <mesh position={[0, -0.125, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width + 0.55, depth + 0.55]} />
        <meshBasicMaterial
          color={accent}
          transparent
          opacity={isHovered || isSelected || isConnectTarget ? 0.24 : 0.1}
        />
      </mesh>
    </group>
  );
};

/** Modelo 3D: Internet / Nube (Globo brillante + anillos orbitales) */
const InternetGlobeModel: React.FC = () => {
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const globeRef = useRef<THREE.Mesh>(null);
  const globeTex = useMemo(() => getGlobeTexture(), []);

  useFrame((_, delta) => {
    if (globeRef.current) globeRef.current.rotation.y += delta * 0.22;
    if (ring1Ref.current) ring1Ref.current.rotation.z += delta * 0.35;
    if (ring2Ref.current) ring2Ref.current.rotation.z -= delta * 0.28;
  });

  return (
    <group position={[0, 1.05, 0]}>
      <mesh ref={globeRef} castShadow>
        <sphereGeometry args={[0.62, 36, 36]} />
        <meshStandardMaterial
          map={globeTex}
          emissive="#0284c7"
          emissiveIntensity={0.65}
          roughness={0.22}
          metalness={0.2}
        />
      </mesh>
      {/* Halo atmosférico */}
      <mesh>
        <sphereGeometry args={[0.68, 28, 28]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.16} />
      </mesh>
      {/* Anillos orbitales luminosos */}
      <mesh ref={ring1Ref} rotation={[1.15, 0.35, 0]}>
        <torusGeometry args={[0.88, 0.022, 12, 64]} />
        <meshStandardMaterial color="#7dd3fc" emissive="#38bdf8" emissiveIntensity={1.6} />
      </mesh>
      <mesh ref={ring2Ref} rotation={[-1.05, -0.4, 0.4]}>
        <torusGeometry args={[0.82, 0.018, 12, 64]} />
        <meshStandardMaterial color="#bae6fd" emissive="#0ea5e9" emissiveIntensity={1.4} />
      </mesh>
    </group>
  );
};

/** Modelo 3D: Firewall (Muro de ladrillos + llama luminosa) */
const FirewallModel: React.FC = () => {
  const brickTex = useMemo(() => getFirewallBrickTexture(), []);
  return (
    <group position={[0, 0.86, 0]}>
      {/* Cuerpo principal de ladrillos */}
      <RoundedBox args={[1.62, 1.05, 0.42]} radius={0.05} smoothness={3} castShadow>
        <meshStandardMaterial
          map={brickTex}
          roughness={0.48}
          metalness={0.12}
          emissive="#7c2d12"
          emissiveIntensity={0.28}
        />
      </RoundedBox>
      {/* Corona superior metálica */}
      <RoundedBox args={[1.7, 0.1, 0.48]} radius={0.03} position={[0, 0.54, 0]} castShadow>
        <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.3} />
      </RoundedBox>
      {/* Luz cálida de llama */}
      <pointLight position={[0, 0.1, 0.5]} color="#f97316" intensity={1.1} distance={3} />
    </group>
  );
};

/** Modelo 3D: Switch Core o Área/Acceso */
const SwitchModel: React.FC<{ isCore: boolean; status: OperationalStatus }> = ({
  isCore,
  status,
}) => {
  const faceTex = useMemo(() => getSwitchFaceplateTexture(isCore, status), [isCore, status]);
  const w = isCore ? 2.45 : 1.78;
  const h = isCore ? 0.42 : 0.32;
  const d = isCore ? 1.28 : 1.02;

  return (
    <group position={[0, 0.34 + h / 2, 0]}>
      <RoundedBox args={[w, h, d]} radius={0.04} smoothness={3} castShadow receiveShadow>
        <meshStandardMaterial color="#1e293b" metalness={0.78} roughness={0.28} />
      </RoundedBox>
      {/* Cara frontal con puertos RJ45 y SFP */}
      <mesh position={[0, 0, d / 2 + 0.005]}>
        <planeGeometry args={[w - 0.08, h - 0.05]} />
        <meshStandardMaterial
          map={faceTex}
          metalness={0.45}
          roughness={0.32}
          emissive="#0c4a6e"
          emissiveIntensity={0.22}
        />
      </mesh>
      {/* Orejas de rack laterales */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (w / 2 + 0.03), 0, d / 2 - 0.04]} castShadow>
          <boxGeometry args={[0.06, h * 0.85, 0.06]} />
          <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}
    </group>
  );
};

/** Modelo 3D: Router / ISP blanco */
const RouterModel: React.FC = () => {
  const frontTex = useMemo(() => getRouterFrontTexture(), []);
  return (
    <group position={[0, 0.47, 0]}>
      <RoundedBox args={[1.46, 0.28, 0.96]} radius={0.05} smoothness={4} castShadow>
        <meshStandardMaterial color="#f1f5f9" metalness={0.18} roughness={0.26} />
      </RoundedBox>
      <mesh position={[0, 0, 0.485]}>
        <planeGeometry args={[1.34, 0.22]} />
        <meshStandardMaterial map={frontTex} roughness={0.3} />
      </mesh>
    </group>
  );
};

/** Modelo 3D: Clúster de Servidores / ESXi / Storage */
const ServerClusterModel: React.FC<{ accent?: string }> = ({ accent = '#38bdf8' }) => {
  const frontTex = useMemo(() => getServerFrontTexture(accent), [accent]);
  const offsets = [-0.46, 0, 0.46];
  return (
    <group position={[0, 0.82, 0]}>
      {offsets.map((ox, idx) => (
        <group key={idx} position={[ox, idx === 1 ? 0.06 : 0, idx === 1 ? -0.14 : 0.08]}>
          <RoundedBox args={[0.38, 1.05, 0.86]} radius={0.03} smoothness={3} castShadow>
            <meshStandardMaterial color="#182235" metalness={0.76} roughness={0.28} />
          </RoundedBox>
          <mesh position={[0, 0, 0.435]}>
            <planeGeometry args={[0.34, 0.98]} />
            <meshStandardMaterial
              map={frontTex}
              emissive={accent}
              emissiveIntensity={0.35}
              metalness={0.45}
              roughness={0.3}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/** Modelo 3D: Access Points con antenas y ondas WiFi */
const AccessPointModel: React.FC<{ status: OperationalStatus }> = ({ status }) => {
  const wave1 = useRef<THREE.Mesh>(null);
  const wave2 = useRef<THREE.Mesh>(null);
  const waveColor = status === 'critical' ? '#ef4444' : '#38bdf8';

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (wave1.current) {
      const s = 1 + Math.sin(t * 2.4) * 0.08;
      wave1.current.scale.set(s, s, 1);
    }
    if (wave2.current) {
      const s = 1 + Math.cos(t * 2.4) * 0.08;
      wave2.current.scale.set(s, s, 1);
    }
  });

  const renderAP = (x: number, z: number) => (
    <group position={[x, 0.42, z]}>
      <RoundedBox args={[0.58, 0.16, 0.58]} radius={0.04} smoothness={4} castShadow>
        <meshStandardMaterial color="#f8fafc" metalness={0.15} roughness={0.25} />
      </RoundedBox>
      {/* Antenas */}
      {[-0.18, 0.18].map((ax, i) => (
        <mesh key={i} position={[ax, 0.28, -0.18]} castShadow>
          <cylinderGeometry args={[0.022, 0.03, 0.45, 12]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.2} roughness={0.3} />
        </mesh>
      ))}
      {/* LED central */}
      <mesh position={[0, 0.085, 0.12]}>
        <boxGeometry args={[0.14, 0.02, 0.04]} />
        <meshStandardMaterial color={waveColor} emissive={waveColor} emissiveIntensity={1.6} />
      </mesh>
    </group>
  );

  return (
    <group>
      {renderAP(-0.36, 0.06)}
      {renderAP(0.36, -0.06)}
      {/* Arcos WiFi luminosos */}
      <mesh ref={wave1} position={[0, 1.05, 0]} rotation={[0, 0, Math.PI * 0.22]}>
        <torusGeometry args={[0.32, 0.022, 8, 28, Math.PI * 0.56]} />
        <meshStandardMaterial color={waveColor} emissive={waveColor} emissiveIntensity={1.8} />
      </mesh>
      <mesh ref={wave2} position={[0, 1.15, 0]} rotation={[0, 0, Math.PI * 0.22]}>
        <torusGeometry args={[0.48, 0.02, 8, 28, Math.PI * 0.56]} />
        <meshStandardMaterial color={waveColor} emissive={waveColor} emissiveIntensity={1.4} />
      </mesh>
    </group>
  );
};

/** Modelo 3D: Estaciones PC con monitores brillantes */
const PcClusterModel: React.FC<{ status: OperationalStatus }> = ({ status }) => {
  const screenTex = useMemo(() => getMonitorScreenTexture(status), [status]);

  const renderPC = (x: number, z: number, rotY = 0) => (
    <group position={[x, 0.34, z]} rotation={[0, rotY, 0]}>
      {/* Torre CPU */}
      <RoundedBox args={[0.24, 0.56, 0.52]} radius={0.02} position={[-0.28, 0.28, -0.08]} castShadow>
        <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.32} />
      </RoundedBox>
      {/* Base monitor */}
      <mesh position={[0.14, 0.05, 0]}>
        <boxGeometry args={[0.28, 0.04, 0.22]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0.14, 0.2, -0.04]}>
        <boxGeometry args={[0.07, 0.26, 0.06]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* Pantalla */}
      <RoundedBox args={[0.62, 0.42, 0.05]} radius={0.02} position={[0.14, 0.44, 0]} castShadow>
        <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.35} />
      </RoundedBox>
      <mesh position={[0.14, 0.44, 0.028]}>
        <planeGeometry args={[0.56, 0.36]} />
        <meshStandardMaterial map={screenTex} emissive="#0284c7" emissiveIntensity={0.75} />
      </mesh>
    </group>
  );

  return (
    <group>
      {renderPC(-0.46, 0.14, 0.14)}
      {renderPC(0.38, -0.1, -0.14)}
    </group>
  );
};

/** Modelo 3D: Impresora multifunción + torre de impresión */
const PrinterModel: React.FC = () => (
  <group position={[0, 0.34, 0]}>
    {/* Cuerpo principal blanco */}
    <RoundedBox args={[0.96, 0.56, 0.84]} radius={0.05} position={[0.16, 0.28, 0]} castShadow>
      <meshStandardMaterial color="#f8fafc" metalness={0.14} roughness={0.28} />
    </RoundedBox>
    {/* Tapa escáner superior oscura */}
    <RoundedBox args={[0.92, 0.08, 0.8]} radius={0.03} position={[0.16, 0.58, 0]} castShadow>
      <meshStandardMaterial color="#1e293b" metalness={0.55} roughness={0.35} />
    </RoundedBox>
    {/* Bandeja de papel frontal */}
    <mesh position={[0.16, 0.28, 0.44]}>
      <boxGeometry args={[0.56, 0.04, 0.2]} />
      <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
    </mesh>
    {/* Panel LCD frontal */}
    <mesh position={[0.46, 0.48, 0.425]} rotation={[-0.3, 0, 0]}>
      <planeGeometry args={[0.2, 0.1]} />
      <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.9} />
    </mesh>
    {/* Torre de respaldo / servidor de impresión */}
    <RoundedBox args={[0.28, 0.62, 0.56]} radius={0.03} position={[-0.56, 0.31, -0.05]} castShadow>
      <meshStandardMaterial color="#1e293b" metalness={0.72} roughness={0.3} />
    </RoundedBox>
  </group>
);

/** Modelo 3D: UPS / Cámara / Otros equipos */
const GenericInfraModel: React.FC<{ type: DeviceType; status: OperationalStatus }> = ({
  type,
  status,
}) => {
  const accent = getStatusAccent(status);

  if (type === 'ups' || type === 'pdu') {
    return (
      <group position={[0, 0.68, 0]}>
        <RoundedBox args={[0.92, 0.72, 0.92]} radius={0.04} castShadow>
          <meshStandardMaterial color="#111827" metalness={0.75} roughness={0.32} />
        </RoundedBox>
        <mesh position={[0, 0.16, 0.465]}>
          <planeGeometry args={[0.42, 0.18]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.1} />
        </mesh>
      </group>
    );
  }

  if (type === 'camera' || type === 'afip_camera') {
    return (
      <group position={[0, 0.65, 0]}>
        <mesh position={[0, -0.15, 0]}>
          <cylinderGeometry args={[0.08, 0.12, 0.36, 16]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.6} roughness={0.3} />
        </mesh>
        <RoundedBox args={[0.46, 0.34, 0.72]} radius={0.05} position={[0, 0.12, 0.1]} castShadow>
          <meshStandardMaterial color="#f1f5f9" metalness={0.25} roughness={0.3} />
        </RoundedBox>
        <mesh position={[0, 0.12, 0.48]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.12, 0.14, 0.08, 20]} />
          <meshStandardMaterial color="#020617" emissive="#38bdf8" emissiveIntensity={0.7} />
        </mesh>
      </group>
    );
  }

  return (
    <group position={[0, 0.64, 0]}>
      <RoundedBox args={[1.05, 0.56, 0.86]} radius={0.05} castShadow>
        <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
      </RoundedBox>
      <mesh position={[0, 0.08, 0.435]}>
        <planeGeometry args={[0.68, 0.24]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.85} />
      </mesh>
    </group>
  );
};

export interface TopologyHardwareNode3DProps {
  node: TopologyNode;
  position: [number, number, number];
  isSelected: boolean;
  isHovered: boolean;
  isConnectTarget: boolean;
  onPointerOver: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut: (e: ThreeEvent<PointerEvent>) => void;
  onPointerDown: (e: ThreeEvent<PointerEvent>) => void;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}

export const TopologyHardwareNode3D: React.FC<TopologyHardwareNode3DProps> = ({
  node,
  position,
  isSelected,
  isHovered,
  isConnectTarget,
  onPointerOver,
  onPointerOut,
  onPointerDown,
  onClick,
}) => {
  const isCore = node.role === 'core';
  const pedWidth = isCore ? 2.75 : node.type === 'pc' || node.type === 'server' || node.type === 'esxi' ? 2.15 : 1.95;
  const pedDepth = isCore ? 1.65 : 1.45;

  const renderHardware = () => {
    switch (node.type) {
      case 'cloud':
        return <InternetGlobeModel />;
      case 'firewall':
        return <FirewallModel />;
      case 'switch':
        return <SwitchModel isCore={isCore} status={node.status} />;
      case 'router':
      case 'link':
      case 'border':
        return <RouterModel />;
      case 'server':
      case 'esxi':
      case 'pserver':
      case 'storage':
        return (
          <ServerClusterModel
            accent={node.type === 'esxi' ? '#a855f7' : node.type === 'storage' ? '#10b981' : '#38bdf8'}
          />
        );
      case 'ap':
      case 'access_point':
        return <AccessPointModel status={node.status} />;
      case 'pc':
        return <PcClusterModel status={node.status} />;
      case 'printer':
        return <PrinterModel />;
      default:
        return <GenericInfraModel type={node.type} status={node.status} />;
    }
  };

  const scale = isHovered || isConnectTarget ? 1.05 : isSelected ? 1.03 : 1;

  return (
    <group
      position={position}
      scale={[scale, scale, scale]}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      <HardwarePedestal
        width={pedWidth}
        depth={pedDepth}
        status={node.status}
        isSelected={isSelected}
        isHovered={isHovered}
        isConnectTarget={isConnectTarget}
      />
      {renderHardware()}
    </group>
  );
};
