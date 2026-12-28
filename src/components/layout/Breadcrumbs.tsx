import React from 'react';
import { Bot, ChevronRight, Home, Building2, Layers, Cpu, Server, Palette, Settings } from 'lucide-react';
import { Site, FunctionalArea, DeviceCategory, Device } from '../../types/monitoring';

interface BreadcrumbsProps {
  currentSite?: Site;
  currentArea?: FunctionalArea;
  currentCategory?: DeviceCategory;
  currentDevice?: Device;
  isGlobalAreaView?: boolean;
  isTopologyView?: boolean;
  isThemesView?: boolean;
  isSettingsView?: boolean;
  isChatView?: boolean;
  onNavigateHome: () => void;
  onNavigateSite?: (siteId: string) => void;
  onNavigateArea?: (areaId: string) => void;
  onNavigateCategory?: (categoryId: string) => void;
}

export const Breadcrumbs: React.FC<BreadcrumbsProps> = ({
  currentSite,
  currentArea,
  currentCategory,
  currentDevice,
  isGlobalAreaView,
  isTopologyView,
  isThemesView,
  isSettingsView,
  isChatView,
  onNavigateHome,
  onNavigateSite,
  onNavigateArea,
  onNavigateCategory,
}) => {
  return (
    <nav className="w-full theme-breadcrumbs py-2.5 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto flex items-center gap-1.5 text-xs theme-text-muted overflow-x-auto whitespace-nowrap scrollbar-none">
        {/* Home / Overview */}
        <button
          onClick={onNavigateHome}
          className="flex items-center gap-1 hover:opacity-80 transition-opacity shrink-0 theme-text-secondary font-medium"
        >
          <Home className="w-3.5 h-3.5 theme-text-accent" />
          <span>Overview</span>
        </button>

        {/* Themes View indicator */}
        {isThemesView && (
          <>
            <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
            <span className="flex items-center gap-1.5 theme-text-accent font-semibold shrink-0">
              <Palette className="w-3.5 h-3.5" />
              <span>Temas Visuales</span>
            </span>
          </>
        )}

        {/* Settings View indicator */}
        {isSettingsView && (
          <>
            <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
            <span className="flex items-center gap-1.5 theme-text-accent font-semibold shrink-0">
              <Settings className="w-3.5 h-3.5" />
              <span>Configuración</span>
            </span>
          </>
        )}

        {/* Chat / Assistant View indicator */}
        {isChatView && (
          <>
            <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
            <span className="flex items-center gap-1.5 theme-text-accent font-semibold shrink-0">
              <Bot className="w-3.5 h-3.5" />
              <span>Asistente</span>
            </span>
          </>
        )}

        {/* Global Area View indicator */}
        {isGlobalAreaView && currentArea && (
          <>
            <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
            <span className="flex items-center gap-1 theme-text-accent font-semibold shrink-0">
              <Layers className="w-3.5 h-3.5" />
              <span>{currentArea.name} (Consolidado Global)</span>
            </span>
          </>
        )}

        {/* Site Segment */}
        {!isGlobalAreaView && !isThemesView && !isSettingsView && !isChatView && currentSite && (
          <>
            <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
            <button
              onClick={() => onNavigateSite && onNavigateSite(currentSite.id)}
              className={`flex items-center gap-1 hover:opacity-80 transition-opacity shrink-0 font-medium ${
                !currentArea && !isTopologyView && !currentDevice
                  ? 'theme-text-accent font-semibold'
                  : 'theme-text-secondary'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 theme-text-muted" />
              <span>{currentSite.name}</span>
            </button>
          </>
        )}

        {/* Topology View indicator */}
        {isTopologyView && (
          <>
            <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
            <span className="flex items-center gap-1 theme-text-accent font-semibold shrink-0">
              <Layers className="w-3.5 h-3.5" />
              <span>Topología de Red & Switches</span>
            </span>
          </>
        )}

        {/* Functional Area Segment */}
        {!isGlobalAreaView && !isTopologyView && !isThemesView && !isSettingsView && !isChatView && currentArea && (
          <>
            <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
            <button
              onClick={() => onNavigateArea && onNavigateArea(currentArea.id)}
              className={`flex items-center gap-1 hover:opacity-80 transition-opacity shrink-0 ${
                !currentCategory && !currentDevice
                  ? 'theme-text-accent font-semibold'
                  : 'theme-text-secondary'
              }`}
            >
              <Cpu className="w-3.5 h-3.5 theme-text-muted" />
              <span>{currentArea.name}</span>
            </button>
          </>
        )}

        {/* Category Segment */}
        {currentCategory && (
          <>
            <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
            <button
              onClick={() => onNavigateCategory && onNavigateCategory(currentCategory.id)}
              className={`hover:opacity-80 transition-opacity shrink-0 ${
                !currentDevice ? 'theme-text-accent font-semibold' : 'theme-text-secondary'
              }`}
            >
              <span>{currentCategory.name}</span>
            </button>
          </>
        )}

        {/* Specific Device Segment */}
        {currentDevice && (
          <>
            <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
            <span className="flex items-center gap-1 theme-text-accent font-mono font-semibold shrink-0">
              <Server className="w-3.5 h-3.5" />
              <span>{currentDevice.name}</span>
            </span>
          </>
        )}
      </div>
    </nav>
  );
};
