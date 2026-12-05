import React from 'react';
import { GlassSidebar } from './GlassSidebar';
import { SimpleThreeCanvas } from './SimpleThreeCanvas';

/**
 * Parent component demonstrating GlassSidebar overlay on Three.js Canvas
 * This component shows how to integrate the GlassSidebar with a Three.js scene
 */
export const GlassSidebarDemo: React.FC = () => {
  return (
    <div className="relative w-full h-screen bg-slate-950 overflow-hidden">
      {/* Full-screen Three.js Canvas */}
      <SimpleThreeCanvas
        className="w-full h-full"
      />

      {/* GlassSidebar overlay - standalone glass menu */}
      <GlassSidebar />
    </div>
  );
};

export default GlassSidebarDemo;