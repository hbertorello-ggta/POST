import React from 'react';
import { OperationalStatus } from '../../types/monitoring';
import { CheckCircle2, AlertTriangle, AlertOctagon, HelpCircle } from 'lucide-react';

interface StatusBadgeProps {
  status: OperationalStatus;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  size = 'md',
  showLabel = true,
  className = '',
}) => {
  const sizeClasses = {
    sm: 'text-xs px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
    lg: 'text-sm px-3 py-1.5 gap-2',
  };

  const iconSizes = {
    sm: 'w-3 h-3',
    md: 'w-3.5 h-3.5',
    lg: 'w-4 h-4',
  };

  switch (status) {
    case 'normal':
      return (
        <span
          className={`inline-flex items-center font-medium font-mono theme-status-normal ${sizeClasses[size]} ${className}`}
        >
          <CheckCircle2 className={`${iconSizes[size]} shrink-0`} />
          {showLabel && <span>Normal</span>}
        </span>
      );
    case 'warning':
      return (
        <span
          className={`inline-flex items-center font-medium font-mono theme-status-warning ${sizeClasses[size]} ${className}`}
        >
          <AlertTriangle className={`${iconSizes[size]} shrink-0`} />
          {showLabel && <span>Advertencia</span>}
        </span>
      );
    case 'critical':
      return (
        <span
          className={`inline-flex items-center font-medium font-mono theme-status-critical ${sizeClasses[size]} ${className}`}
        >
          <AlertOctagon className={`${iconSizes[size]} shrink-0 animate-pulse`} />
          {showLabel && <span>Crítico</span>}
        </span>
      );
    case 'unknown':
    default:
      return (
        <span
          className={`inline-flex items-center font-medium font-mono theme-status-unknown ${sizeClasses[size]} ${className}`}
        >
          <HelpCircle className={`${iconSizes[size]} shrink-0`} />
          {showLabel && <span>Sin Información</span>}
        </span>
      );
  }
};
