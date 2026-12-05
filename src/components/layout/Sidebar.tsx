import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '../../lib/utils';
import { SquareArrowRight } from 'lucide-react';

interface SidebarProps {
  className?: string;
  children?: React.ReactNode;
}

export const Sidebar: React.FC<SidebarProps> = ({ className, children }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Show sidebar on hover or if already expanded
  useEffect(() => {
    if (isExpanded) return;
    
    if (isHovering || isExpanded) {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      return;
    }

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [isHovering, isExpanded]);

  const handleMouseEnter = () => {
    setIsHovering(true);
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  const handleMouseLeave = () => {
    setIsHovering(false);
  };

  const toggleSidebar = () => {
    setIsExpanded(!isExpanded);
  };

  const animationVariants = {
    initial: { opacity: 0, x: 20 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: 20 },
  };

  return (
    <div
      ref={sidebarRef}
      className={cn(
        'fixed bottom-6 left-6 z-40 pointer-events-none',
        className
      )}
    >
      <div
        className="pointer-events-auto"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <AnimatePresence>
          {isExpanded && (
            <motion.div
              key="expanded"
              variants={animationVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
              className={cn(
                'flex items-center gap-3 px-4 py-3',
                'bg-gradient-to-r from-[#0a1122]/80 to-[#1a1b2a]/80',
                'backdrop-blur-xl border border-white/10',
                'shadow-[0_8px_32px_rgba(0,0,0,0.4)] rounded-xl',
                'overflow-hidden',
              )}
            >
              {children}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Toggle button */}
        <motion.button
          onClick={toggleSidebar}
          whileHover={{ scale: 1.05, transition: { duration: 0.15 } }}
          whileTap={{ scale: 0.95, transition: { duration: 0.1 } }}
          className={cn(
            'w-12 h-12 rounded-full',
            'bg-gradient-to-r from-[#2563eb] to-[#3b82f6]',
            'shadow-[0_4px_20px_rgba(37,99,235,0.4)]',
            'flex items-center justify-center',
            'text-white',
            'pointer-events-auto',
            'transition-all duration-200',
            'hover:shadow-[0_6px_25px_rgba(37,99,235,0.5)]',
          )}
          title="Toggle sidebar"
        >
          <SquareArrowRight className="w-5 h-5" />
        </motion.button>
      </div>
    </div>
  );
};