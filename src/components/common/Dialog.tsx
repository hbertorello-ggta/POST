import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  footer,
  size = 'md',
  closeOnOverlayClick = true,
  closeOnEscape = true,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusedElement = useRef<HTMLElement | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);

  // Handle escape key
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!closeOnEscape) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, closeOnEscape, onOpenChange]);

  // Trap focus
  useEffect(() => {
    if (!open) return;

    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );

    if (focusables && focusables.length > 0) {
      previousFocusedElement.current = document.activeElement as HTMLElement;
      focusables[0]?.focus();

      const handleTab = (e: KeyboardEvent) => {
        if (e.key !== 'Tab') return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };

      document.addEventListener('keydown', handleTab);
      return () => document.removeEventListener('keydown', handleTab);
    }
  }, [open]);

  // Restore focus on close
  useEffect(() => {
    if (!open && previousFocusedElement.current) {
      previousFocusedElement.current.focus();
    }
  }, [open]);

  // Handle overlay click
  const handleOverlayClick = (e: React.MouseEvent) => {
    if (!closeOnOverlayClick) return;
    if (e.target === e.currentTarget) {
      onOpenChange(false);
    }
  };

  // Size variants
  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
  };

  // Animation variants
  const variants = {
    initial: { opacity: 0, scale: 0.93, y: 20 },
    animate: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
    },
    exit: {
      opacity: 0,
      scale: 0.96,
      y: 10,
      transition: { duration: 0.16, ease: [0.4, 0, 1, 1] },
    },
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title ? undefined : 'Diálogo'}
          aria-labelledby={title ? 'dialog-title' : undefined}
          aria-describedby={description ? 'dialog-description' : undefined}
          aria-live="polite"
          onMouseDown={handleOverlayClick}
          className={cn(
            'fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6',
            'bg-black/60 backdrop-blur-sm',
            className
          )}
        >
          <motion.div
            ref={dialogRef}
            variants={variants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={cn(
              'relative w-full rounded-xl theme-card-elevated overflow-hidden',
              sizeClasses[size],
              'flex flex-col'
            )}
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            {/* Header */}
            {(title || description) && (
              <div className="px-5 py-3.5 border-b border-border-divider">
                {title && (
                  <h2 id="dialog-title" className="text-lg font-semibold font-mono text-text-primary">
                    {title}
                  </h2>
                )}
                {description && (
                  <p id="dialog-description" className="text-xs text-text-muted font-sans mt-0.5">
                    {description}
                  </p>
                )}
              </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5">{children}</div>

            {/* Footer */}
            {footer && (
              <div className="px-5 py-3 border-t border-border-divider">
                {footer}
              </div>
            )}

            {/* Close button */}
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="absolute top-3 right-3 z-40 p-1.5 rounded-full bg-surface-subtle hover:bg-surface-alt transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4 text-text-muted hover:text-text-primary" />
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};