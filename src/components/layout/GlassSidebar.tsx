import React, { useState } from 'react';
import {
  motion,
  AnimatePresence,
  useSpring,
  useMotionValue,
  useTransform,
  useReducedMotion,
} from 'framer-motion';
import { Bot, Palette, Settings } from 'lucide-react';
import { cn } from '../../lib/utils';
import { buildLabel } from '../../lib/build-info';

/**
 * Icono Lucide `square-arrow-right-enter` (SVG inline compatible con lucide-react@0.363.0).
 */
const SquareArrowRightEnterIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M10 12h10" />
    <path d="m16 8 4 4-4 4" />
    <path d="M12 20h7a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-7" />
    <path d="M3 12h4" />
  </svg>
);

/**
 * Divisor horizontal adaptado dinámicamente a las variables del tema activo.
 */
const ThemeRadialDivider: React.FC = () => (
  <div
    aria-hidden="true"
    className="w-full h-[1px] shrink-0 opacity-75"
    style={{
      background:
        'radial-gradient(ellipse at center, var(--border-divider) 0%, transparent 100%)',
    }}
  />
);

export type SidebarSectionId = 'asistente' | 'tema' | 'configuracion';

interface MenuLinkItem {
  id: SidebarSectionId;
  label: string;
  href: string;
  icon: React.ElementType;
}

const MENU_ITEMS: MenuLinkItem[] = [
  { id: 'asistente', label: 'Asistente', href: '#asistente', icon: Bot },
  { id: 'tema', label: 'Tema', href: '#tema', icon: Palette },
  { id: 'configuracion', label: 'Configuración', href: '#configuracion', icon: Settings },
];

const FALLBACK_USER = {
  name: 'Usuario',
  role: 'SESIÓN ACTIVA',
  initials: 'U',
};

const COMPACT_WIDTH = 76;
const EXPANDED_WIDTH = 256;

export interface GlassSidebarProps {
  className?: string;
  activeSection?: SidebarSectionId | null;
  onSelectSection?: (section: SidebarSectionId) => void;
  visibleSections?: SidebarSectionId[];
  currentUser?: { name: string; role: string; initials: string };
}

export const GlassSidebar: React.FC<GlassSidebarProps> = ({
  className,
  activeSection = null,
  onSelectSection,
  visibleSections,
  currentUser,
}) => {
  const sidebarUser = currentUser ?? FALLBACK_USER;
  const menuItems = visibleSections
    ? MENU_ITEMS.filter((item) => visibleSections.includes(item.id))
    : MENU_ITEMS;
  const [isExpanded, setIsExpanded] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const sidebarWidth = useSpring(COMPACT_WIDTH, {
    stiffness: 280,
    damping: 28,
    mass: 0.9,
  });

  // Tilt 3D sutil según posición del puntero dentro de la barra
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const tiltRotateY = useTransform(mouseX, [-0.5, 0.5], prefersReducedMotion ? [0, 0] : [-1.5, 1.5]);
  const tiltRotateX = useTransform(mouseY, [-0.5, 0.5], prefersReducedMotion ? [0, 0] : [1.5, -1.5]);

  const handleToggle = () => {
    const next = !isExpanded;
    setIsExpanded(next);
    sidebarWidth.set(next ? EXPANDED_WIDTH : COMPACT_WIDTH);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    mouseX.set((e.clientX - rect.left) / rect.width - 0.5);
    mouseY.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handlePointerLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
    setHoveredId(null);
  };

  const handleMenuClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    itemId?: SidebarSectionId
  ) => {
    e.preventDefault();
    if (itemId && onSelectSection) {
      onSelectSection(itemId);
    }
  };

  return (
    <div
      className={cn('fixed left-3 top-[112px] bottom-4 z-50 pointer-events-none', className)}
      style={{ perspective: '1200px' }}
    >
      <motion.aside
        aria-label="Menu"
        data-expanded={isExpanded}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{
          width: prefersReducedMotion ? (isExpanded ? EXPANDED_WIDTH : COMPACT_WIDTH) : sidebarWidth,
          rotateX: tiltRotateX,
          rotateY: tiltRotateY,
          transformStyle: 'preserve-3d',
          transformOrigin: 'left center',
          background: 'var(--sidebar-bg)',
          backdropFilter: 'var(--backdrop-blur)',
          WebkitBackdropFilter: 'var(--backdrop-blur)',
          boxShadow: 'var(--sidebar-shadow)',
          borderColor: 'var(--sidebar-border)',
          borderWidth: 'var(--border-width)',
          borderStyle: 'var(--border-style)',
          borderRadius: 'calc(var(--radius-card) * 1.5)',
          color: 'var(--text-primary)',
          fontFamily: 'var(--font-sans)',
        }}
        animate={
          prefersReducedMotion
            ? undefined
            : {
                scale: isExpanded ? 1 : 0.994,
              }
        }
        transition={{ type: 'spring', stiffness: 280, damping: 28 }}
        className="pointer-events-auto relative h-full flex flex-col select-none transition-colors duration-200"
      >
        {/* Brillo ambiental superior */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{ borderRadius: 'calc(var(--radius-card) * 1.5)' }}
        >
          <div
            className="absolute inset-x-4 top-0 h-[1px]"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, var(--accent-primary) 50%, transparent 100%)',
              opacity: 0.45,
            }}
          />
          <div
            className="absolute -top-12 -left-10 w-44 h-44 rounded-full blur-[42px] opacity-25"
            style={{
              background: 'radial-gradient(circle, var(--accent-primary), transparent 70%)',
            }}
          />
        </div>

        {/* Cabecera */}
        <div
          className={cn(
            'relative z-10 flex px-4 pt-4 pb-3.5',
            isExpanded ? 'flex-row items-center justify-between' : 'flex-col items-center gap-2'
          )}
          style={{ transformStyle: 'preserve-3d' }}
        >
          {!isExpanded && (
            <motion.button
              type="button"
              onClick={handleToggle}
              aria-expanded={isExpanded}
              aria-label="Expandir Menu"
              title="Expandir Menu"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.06 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              className="relative flex items-center justify-center w-10 h-10 shrink-0 transition-colors focus:outline-none"
              style={{
                transformStyle: 'preserve-3d',
                borderRadius: 'var(--radius-button)',
                backgroundColor: 'var(--bg-surface-subtle)',
                borderWidth: '1px',
                borderStyle: 'var(--border-style)',
                borderColor: 'var(--sidebar-border)',
                color: 'var(--text-primary)',
                boxShadow: '0 0 14px var(--accent-glow)',
              }}
            >
              <motion.div
                animate={prefersReducedMotion ? undefined : { rotateY: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                className="flex items-center justify-center"
              >
                <SquareArrowRightEnterIcon className="w-5 h-5" />
              </motion.div>
            </motion.button>
          )}

          {/* Título Menu */}
          <AnimatePresence initial={false} mode="popLayout">
            {isExpanded ? (
              <motion.span
                key="menu-title-expanded"
                initial={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, x: -12, rotateY: -26, filter: 'blur(4px)' }
                }
                animate={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 1, x: 0, rotateY: 0, filter: 'blur(0px)' }
                }
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, x: -10, rotateY: -20, filter: 'blur(3px)' }
                }
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="pl-2 text-[15px] font-semibold tracking-[0.04em] whitespace-nowrap"
                style={{
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-display)',
                }}
              >
                Menu
              </motion.span>
            ) : (
              <motion.span
                key="menu-title-compact"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="text-[10px] font-medium tracking-[0.4px] uppercase"
                style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
              >
                Menu
              </motion.span>
            )}
          </AnimatePresence>

          {isExpanded && (
            <motion.button
              type="button"
              onClick={handleToggle}
              aria-expanded={isExpanded}
              aria-label="Compactar Menu"
              title="Compactar Menu"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.06 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              className="relative flex items-center justify-center w-10 h-10 shrink-0 transition-colors focus:outline-none"
              style={{
                transformStyle: 'preserve-3d',
                borderRadius: 'var(--radius-button)',
                backgroundColor: 'var(--bg-surface-subtle)',
                borderWidth: '1px',
                borderStyle: 'var(--border-style)',
                borderColor: 'var(--sidebar-border)',
                color: 'var(--text-primary)',
                boxShadow: '0 0 14px var(--accent-glow)',
              }}
            >
              <motion.div
                animate={prefersReducedMotion ? undefined : { rotateY: 180 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                style={{ transformStyle: 'preserve-3d' }}
                className="flex items-center justify-center"
              >
                <SquareArrowRightEnterIcon className="w-5 h-5" />
              </motion.div>
            </motion.button>
          )}
        </div>

        <ThemeRadialDivider />

        {/* Opciones: Tema y Configuracion */}
        <nav
          className="relative z-10 flex-1 px-3 py-5 flex flex-col gap-2"
          aria-label="Opciones del menu"
        >
          {menuItems.map((item, index) => {
            const Icon = item.icon;
            const isSelected = activeSection === item.id;
            const isHovered = hoveredId === item.id;
            const showHighlight = isSelected || isHovered;

            return (
              <motion.a
                key={item.id}
                href={item.href}
                onClick={(e) => handleMenuClick(e, item.id)}
                onMouseEnter={() => setHoveredId(item.id)}
                onMouseLeave={() => setHoveredId(null)}
                aria-current={isSelected ? 'page' : undefined}
                aria-label={item.label}
                whileHover={
                  prefersReducedMotion
                    ? undefined
                    : {
                        scale: 1.02,
                        rotateX: 4,
                        rotateY: -6,
                        x: isExpanded ? 2 : 0,
                      }
                }
                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 360, damping: 25 }}
                className={cn(
                  'group relative flex items-center py-3.5 transition-colors focus:outline-none',
                  isExpanded ? 'px-4 gap-4 justify-start' : 'px-0 justify-center'
                )}
                style={{
                  transformStyle: 'preserve-3d',
                  borderRadius: 'var(--radius-button)',
                  color: showHighlight ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {/* Tarjeta activa */}
                {isSelected && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 overflow-hidden"
                    style={{
                      borderRadius: 'var(--radius-button)',
                      backgroundColor: 'var(--sidebar-pill-bg)',
                      borderWidth: 'var(--border-width)',
                      borderStyle: 'var(--border-style)',
                      borderColor: 'var(--sidebar-pill-border)',
                      boxShadow: '0 6px 20px -6px var(--accent-glow)',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 blur-[18px] opacity-65"
                      style={{
                        background: 'var(--sidebar-pill-glow)',
                      }}
                    />
                  </motion.span>
                )}

                {!isSelected && isHovered && (
                  <motion.span
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0"
                    style={{
                      borderRadius: 'var(--radius-button)',
                      backgroundColor: 'var(--bg-surface-subtle)',
                      borderWidth: '1px',
                      borderStyle: 'var(--border-style)',
                      borderColor: 'var(--border-color)',
                    }}
                  />
                )}

                <span
                  className="relative z-10 flex items-center justify-center w-6 h-6 shrink-0 transition-all"
                  style={{
                    transform: 'translateZ(10px)',
                    color: isSelected
                      ? 'var(--accent-primary)'
                      : showHighlight
                      ? 'var(--text-primary)'
                      : 'var(--text-muted)',
                  }}
                >
                  <Icon className="w-5 h-5" strokeWidth={1.75} />
                </span>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.span
                      initial={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, x: -10, rotateY: -22 }
                      }
                      animate={
                        prefersReducedMotion
                          ? { opacity: 1 }
                          : { opacity: 1, x: 0, rotateY: 0 }
                      }
                      exit={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, x: -8, rotateY: -18 }
                      }
                      transition={{
                        duration: 0.2,
                        delay: prefersReducedMotion ? 0 : index * 0.04,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="relative z-10 text-[14px] font-medium leading-[20px] whitespace-nowrap"
                      style={{
                        transform: 'translateZ(14px)',
                      }}
                    >
                      {item.label}
                    </motion.span>
                  )}
                </AnimatePresence>

                {/* Popover flotante cuando está compacta */}
                <AnimatePresence>
                  {!isExpanded && isHovered && (
                    <motion.span
                      initial={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, x: -6, rotateY: -18, scale: 0.96 }
                      }
                      animate={
                        prefersReducedMotion
                          ? { opacity: 1 }
                          : { opacity: 1, x: 0, rotateY: 0, scale: 1 }
                      }
                      exit={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, x: -4, rotateY: -12, scale: 0.96 }
                      }
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="pointer-events-none absolute left-[calc(100%+14px)] px-3.5 py-2 text-[12px] font-medium whitespace-nowrap"
                      style={{
                        borderRadius: 'var(--radius-button)',
                        borderWidth: 'var(--border-width)',
                        borderStyle: 'var(--border-style)',
                        borderColor: 'var(--sidebar-border)',
                        backgroundColor: 'var(--sidebar-popover-bg)',
                        color: 'var(--text-primary)',
                        boxShadow: 'var(--shadow-card)',
                        backdropFilter: 'var(--backdrop-blur)',
                        WebkitBackdropFilter: 'var(--backdrop-blur)',
                      }}
                    >
                      {item.label}
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.a>
            );
          })}
        </nav>

        <ThemeRadialDivider />

        {/* Pie: Círculo del usuario logueado */}
        <div className="relative z-10 px-3 py-4">
          <motion.a
            href="#usuario"
            onClick={(e) => handleMenuClick(e)}
            onMouseEnter={() => setHoveredId('user')}
            onMouseLeave={() => setHoveredId(null)}
            whileHover={
              prefersReducedMotion
                ? undefined
                : { scale: 1.03, rotateX: 4, rotateY: -6 }
            }
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            className={cn(
              'relative flex items-center py-2 transition-colors focus:outline-none',
              isExpanded ? 'px-3 gap-3.5 justify-start' : 'px-0 justify-center'
            )}
            style={{
              transformStyle: 'preserve-3d',
              borderRadius: 'var(--radius-button)',
              color: 'var(--text-primary)',
            }}
          >
            {/* Avatar circular con punto online */}
            <div
              className="relative w-11 h-11 rounded-full shrink-0 flex items-center justify-center"
              style={{
                transform: 'translateZ(12px)',
                borderWidth: 'var(--border-width)',
                borderStyle: 'solid',
                borderColor: 'var(--sidebar-border)',
                background: 'var(--accent-soft)',
                boxShadow: '0 6px 18px var(--accent-glow)',
              }}
            >
              <span
                className="text-[13px] font-semibold tracking-wide"
                style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}
              >
                {sidebarUser.initials}
              </span>
              <span
                className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2"
                style={{
                  backgroundColor: 'var(--status-ok-text)',
                  borderColor: 'var(--bg-surface)',
                }}
                aria-hidden="true"
              />
            </div>

            <AnimatePresence initial={false}>
              {isExpanded && (
                <motion.div
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: -10, rotateY: -20 }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 1, x: 0, rotateY: 0 }
                  }
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: -8, rotateY: -16 }
                  }
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="min-w-0 leading-tight"
                >
                  <div
                    className="text-[10px] font-medium tracking-[0.4px] uppercase truncate"
                    style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
                  >
                    {sidebarUser.role}
                  </div>
                  <div
                    className="text-[14px] font-medium truncate mt-0.5"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {sidebarUser.name}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Popover flotante para el usuario cuando está compacta */}
            <AnimatePresence>
              {!isExpanded && hoveredId === 'user' && (
                <motion.span
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: -6, rotateY: -18, scale: 0.96 }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 1, x: 0, rotateY: 0, scale: 1 }
                  }
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: -4, rotateY: -12, scale: 0.96 }
                  }
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none absolute left-[calc(100%+14px)] px-3.5 py-2 text-left whitespace-nowrap"
                  style={{
                    borderRadius: 'var(--radius-button)',
                    borderWidth: 'var(--border-width)',
                    borderStyle: 'var(--border-style)',
                    borderColor: 'var(--sidebar-border)',
                    backgroundColor: 'var(--sidebar-popover-bg)',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--shadow-card)',
                    backdropFilter: 'var(--backdrop-blur)',
                    WebkitBackdropFilter: 'var(--backdrop-blur)',
                  }}
                >
                  <span
                    className="block text-[10px] tracking-[0.4px] uppercase"
                    style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
                  >
                    {sidebarUser.role}
                  </span>
                  <span
                    className="block text-[12px] font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {sidebarUser.name}
                  </span>
                  <span
                    className="block text-[10px] mt-1"
                    style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
                  >
                    {buildLabel}
                  </span>
                </motion.span>
              )}
            </AnimatePresence>
          </motion.a>

          {/* Version desplegada: v1.0.0 · commit · prod|qas */}
          {isExpanded && (
            <div
              className="px-3 mt-1.5 truncate text-[10px] tracking-[0.3px]"
              style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
              title={'Build ' + buildLabel}
            >
              {buildLabel}
            </div>
          )}
        </div>
      </motion.aside>
    </div>
  );
};
