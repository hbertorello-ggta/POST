/**
 * Routing paths for POST application
 * Centralized route definitions for use across components
 */

export const ROUTES = {
  overview: '/',
  siteDetail: (siteId: string) => `/sites/${siteId}`,
  deviceDetail: (siteId: string, deviceId: string) => `/sites/${siteId}/devices/${deviceId}`,
  topology: (siteId: string) => `/sites/${siteId}/topology`,
  settings: (tab?: string) => (tab ? `/config/${tab}` : '/config'),
  themes: '/themes',
  chat: '/chat',
  globalArea: (areaId: string) => `/areas/${areaId}`,
} as const;

export type RoutePath = '/' | `/sites/${string}` | `/sites/${string}/devices/${string}` | `/sites/${string}/topology` | `/config` | `/config/${string}` | '/themes' | '/chat' | `/areas/${string}`;

/**
 * Parse current URL to extract route parameters
 */
export function parseRoute(pathname: string): {
  route: keyof typeof ROUTES | null;
  siteId?: string;
  deviceId?: string;
  areaId?: string;
  configTab?: string;
} {
  const segments = pathname.split('/').filter(Boolean);

  if (segments.length === 0 || segments[0] === '') {
    return { route: 'overview' };
  }

  const first = segments[0];

  if (first === 'sites' && segments.length >= 2) {
    const siteId = segments[1];
    if (segments.length >= 4 && segments[2] === 'devices') {
      return { route: 'siteDetail', siteId, deviceId: segments[3] };
    }
    if (segments.length >= 3 && segments[2] === 'topology') {
      return { route: 'topology', siteId };
    }
    return { route: 'siteDetail', siteId };
  }

  if (first === 'areas' && segments.length >= 2) {
    return { route: 'globalArea', areaId: segments[1] };
  }

  if (first === 'config') {
    if (segments.length >= 2) {
      return { route: 'settings', configTab: segments[1] };
    }
    return { route: 'settings' };
  }

  if (first === 'themes') {
    return { route: 'themes' };
  }

  if (first === 'chat') {
    return { route: 'chat' };
  }

  return { route: null };
}

/**
 * Convert route params to viewMode
 */
export function routeToViewMode(routeInfo: {
  route: string | null;
  siteId?: string;
  deviceId?: string;
  areaId?: string;
}): 'overview' | 'site_detail' | 'global_area' | 'topology' | 'themes' | 'settings' | 'chat' {
  switch (routeInfo.route) {
    case 'siteDetail':
      return 'site_detail';
    case 'topology':
      return 'topology';
    case 'globalArea':
      return 'global_area';
    case 'settings':
      return 'settings';
    case 'themes':
      return 'themes';
    case 'chat':
      return 'chat';
    default:
      return 'overview';
  }
}