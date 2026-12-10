import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { OperationalStatus, DeviceCriticality } from '../types/monitoring';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPct(n: number, d = 1): string {
  return `${n.toFixed(d)}%`;
}

/**
 * E-09: Unifica '--', '0,00%', 'Sin datos' → '--' solo
 * Muestra '--' cuando no hay datos válidos o el sitio está en estado unknown.
 * Para disponibilidad válida (0-100), muestra el valor formateado.
 * @param deviceCount - Opcional, número de dispositivos (solo usar para sites, 0 = sin hosts)
 */
export function formatAvailability(availability: number, status: OperationalStatus, deviceCount?: number): string {
  // Si el sitio está en estado 'unknown' o no hay datos, mostrar '--'
  if (status === 'unknown' || availability === null || availability === undefined || Number.isNaN(availability)) {
    return '--';
  }
  // Si deviceCount es explícitamente 0, significa "sin hosts monitoreados"
  if (deviceCount === 0) {
    return '--';
  }
  // Formatear disponibilidad válida con 2 decimales
  return `${availability.toFixed(2)}%`;
}

export function formatDuration(durationMinutes: number): string {
  if (durationMinutes < 60) return `${durationMinutes}m`;
  const h = Math.floor(durationMinutes / 60);
  const m = durationMinutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function getStatusLabel(status: OperationalStatus): string {
  switch (status) {
    case 'normal':
      return 'Normal';
    case 'warning':
      return 'Advertencia';
    case 'critical':
      return 'Crítico';
    case 'unknown':
    default:
      return 'Sin Datos';
  }
}

export function getCriticalityLabel(crit: DeviceCriticality): string {
  return crit === 'productive' ? 'Productivo' : 'Apoyo';
}
