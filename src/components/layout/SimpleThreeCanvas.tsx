import React, { useRef, useEffect, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, Html } from '@react-three/drei';
import * as THREE from 'three';
import { motion } from 'framer-motion';
import { EASE_OUT } from '../../lib/motion';
import type { StarsProps } from '@react-three/drei';

interface SimpleThreeCanvasProps {
  /** Currently active tab to sync with sidebar */
  activeTab?: string;
  /** Callback when tab changes from canvas */
  onTabChange?: (tabId: string) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Floating animated spheres in the background
 */
const FloatingSpheres: React.FC = () => {
  const groupRef = useRef<THREE.Group>(null);
  const spheresRef = useRef<THREE.Mesh[]>([]);

  // Initialize spheres
  useEffect(() => {
    if (!groupRef.current) return;

    const geometry = new THREE.IcosahedronGeometry(1, 1);
    
    for (let i = 0; i < 5; i++) {
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(i / 5 + 0.5, 0.6, 0.5),
        transparent: true,
        opacity: 0.15,
        metalness: 0.3,
        roughness: 0.7,
      });
      
      const sphere = new THREE.Mesh(geometry, material);
      sphere.position.set(
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 20
      );
      sphere.scale.setScalar(0.5 + Math.random() * 1.5);
      
      // Store original position and random animation parameters
      sphere.userData = {
        originalPosition: sphere.position.clone(),
        speed: 0.2 + Math.random() * 0.3,
        amplitude: 1 + Math.random() * 2,
        phase: Math.random() * Math.PI * 2,
      };
      
      groupRef.current.add(sphere);
      spheresRef.current.push(sphere);
    }
  }, []);

  // Animate spheres
  useFrame((state, delta) => {
    const time = state.clock.getElapsedTime();
    
    spheresRef.current.forEach((sphere) => {
      const { originalPosition, speed, amplitude, phase } = sphere.userData;
      
      sphere.position.x = originalPosition.x + Math.sin(time * speed + phase) * amplitude;
      sphere.position.y = originalPosition.y + Math.cos(time * speed * 0.7 + phase) * amplitude * 0.5;
      sphere.position.z = originalPosition.z + Math.sin(time * speed * 1.3 + phase) * amplitude;
      
      sphere.rotation.x += delta * 0.1;
      sphere.rotation.y += delta * 0.15;
    });
  });

  return <group ref={groupRef} />;
};

/**
 * Grid floor with glow effect
 */
const GridFloor: React.FC = () => {
  const gridRef = useRef<THREE.GridHelper>(null);
  
  useFrame(() => {
    if (gridRef.current) {
      // Subtle color pulse
      const time = Date.now() * 0.001;
      const intensity = 0.3 + Math.sin(time) * 0.1;
      gridRef.current.material.opacity = intensity;
    }
  });

  return (
    <gridHelper
      ref={gridRef}
      args={[50, 50, 0x00ffff, 0x1a1f2e]}
      position={[0, -5, 0]}
    />
  );
};

/**
 * Spotlight following mouse cursor
 */
const CursorSpotlight: React.FC = () => {
  const { viewport } = useThree();
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  
  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      setMouse({
        x: (event.clientX / viewport.width) * 2 - 1,
        y: -(event.clientY / viewport.height) * 2 + 1,
      });
    };
    
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [viewport]);
  
  const spotlightRef = useRef<THREE.SpotLight>(null);
  const targetRef = useRef<THREE.Object3D>(new THREE.Object3D());
  
  useFrame((state) => {
    if (spotlightRef.current && targetRef.current) {
      // Smoothly follow mouse
      const target = new THREE.Vector3(
        mouse.x * 15,
        10,
        mouse.y * 15
      );
      targetRef.current.position.lerp(target, 0.05);
      targetRef.current.updateMatrixWorld();
    }
  });
  
  return (
    <spotLight
      ref={spotlightRef}
      position={[0, 20, 0]}
      angle={0.3}
      penumbra={0.5}
      decay={2}
      intensity={2}
      color="#38bdf8"
      castShadow
      shadow-mapSize-width={1024}
      shadow-mapSize-height={1024}
      target={targetRef.current}
    />
  );
};

/**
 * Tab indicator that shows current active tab in the scene
 */
const TabIndicator: React.FC<{ activeTab?: string }> = ({ activeTab }) => {
  const tabPositions: Record<string, THREE.Vector3> = {
    scene: new THREE.Vector3(-8, 0, 0),
    illumination: new THREE.Vector3(-4, 0, 0),
    materials: new THREE.Vector3(0, 0, 0),
    camera: new THREE.Vector3(4, 0, 0),
    settings: new THREE.Vector3(8, 0, 0),
  };
  
  const targetPos = tabPositions[activeTab || 'scene'] || new THREE.Vector3(0, 0, 0);
  const [currentPos, setCurrentPos] = useState(targetPos.clone());
  
  useFrame((state, delta) => {
    // Smoothly interpolate to target position
    currentPos.lerp(targetPos, delta * 5);
    setCurrentPos(currentPos.clone());
  });
  
  return (
    <group position={currentPos.toArray()}>
      <mesh>
        <torusGeometry args={[0.5, 0.1, 8, 16]} />
        <meshBasicMaterial 
          color="#38bdf8" 
          transparent 
          opacity={0.6}
          wireframe
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.3, 16, 16]} />
        <meshBasicMaterial 
          color="#8b5cf6" 
          transparent 
          opacity={0.8}
        />
      </mesh>
    </group>
  );
};

/**
 * Main Three.js Scene Component
 */
const ThreeScene: React.FC<{ activeTab?: string }> = ({ activeTab }) => {
  return (
    <>
      {/* Ambient lighting */}
      <ambientLight color="#ffffff" intensity={0.3} />
      
      {/* Directional light with cyan tint */}
      <directionalLight 
        position={[10, 15, 10]} 
        intensity={1.5}
        color="#ffffff"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={0.1}
        shadow-camera-far={50}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
      />
      
      {/* Secondary violet directional light */}
      <directionalLight 
        position={[-10, 10, -10]} 
        intensity={0.8}
        color="#a855f7"
      />
      
      {/* Cursor spotlight */}
      <CursorSpotlight />
      
      {/* Floating animated spheres */}
      <FloatingSpheres />
      
      {/* Grid floor */}
      <GridFloor />
      
      {/* Tab indicator */}
      <TabIndicator activeTab={activeTab} />
      
      {/* Central decorative object */}
      <group position={[0, 2, 0]}>
        <mesh
          rotation={[0, 0.5, 0]}
          scale={2}
        >
          <icosahedronGeometry args={[1, 0]} />
          <meshPhysicalMaterial
            color="#1e293b"
            metalness={0.2}
            roughness={0.4}
            transmission={0.3}
            thickness={0.5}
            ior={1.5}
            envMapIntensity={1}
            clearcoat={0.5}
            clearcoatRoughness={0.1}
          />
        </mesh>
        <mesh
          rotation={[0, -0.3, 0]}
          scale={1.8}
        >
          <icosahedronGeometry args={[1, 1]} />
          <meshBasicMaterial
            color="#38bdf8"
            wireframe
            transparent
            opacity={0.1}
          />
        </mesh>
      </group>
      
      {/* Stars background */}
      <Stars radius={100} depth={50} count={2000} factor={4} saturation={0} />
    </>
  );
};

/**
 * SimpleThreeCanvas - Full-screen Three.js canvas with R3F
 * Overlays GlassSidebar at z-index 50
 */
export const SimpleThreeCanvas: React.FC<SimpleThreeCanvasProps> = ({
  activeTab,
  onTabChange,
  className = '',
}) => {
  const [isReady, setIsReady] = useState(false);
  
  return (
    <div className={`relative w-full h-full ${className}`}>
      <Canvas
        camera={{ position: [0, 5, 15], fov: 50 }}
        gl={{ 
          antialias: true, 
          alpha: true,
          preserveDrawingBuffer: true,
        }}
        shadows
        onCreated={({ gl }) => {
          gl.setClearColor(0x0d111c, 1);
          setIsReady(true);
        }}
        style={{ 
          width: '100%', 
          height: '100%', 
          display: 'block',
          zIndex: 1,
        }}
      >
        {/* Fog for depth */}
        <fog attach="fog" args={['#0d111c', 5, 60]} />
        
        {/* Scene content */}
        <ThreeScene activeTab={activeTab} />
        
        {/* OrbitControls - stops propagation to not interfere with sidebar */}
        <OrbitControls
          enablePan={true}
          enableZoom={true}
          enableRotate={true}
          minDistance={5}
          maxDistance={50}
          makeDefault
          onStart={(e) => {
            // Prevent event from bubbling to sidebar - d3-fire event
            const event = e as Event & { stopPropagation?: () => void };
            if (event.stopPropagation) {
              event.stopPropagation();
            }
          }}
        />
      </Canvas>
      
      {/* Loading overlay */}
      {!isReady && (
        <div className="fixed inset-0 flex items-center justify-center z-10 bg-slate-950/90 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="flex flex-col items-center gap-4 text-cyan-400"
          >
            <div className="w-12 h-12 border-4 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin" />
            <span className="text-lg font-medium">Inicializando escena 3D...</span>
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default SimpleThreeCanvas;