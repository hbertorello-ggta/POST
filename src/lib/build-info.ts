/** Datos del build, inyectados por vite.config.ts desde build-info.json. */
export const buildInfo = {
  version: __APP_VERSION__,
  commit: __APP_COMMIT__,
  env: __APP_ENV__,
  dirty: __APP_DIRTY__,
  builtAt: __APP_BUILD_TIME__,
} as const;

/** Etiqueta corta para mostrar en la interfaz: "v1.0.0 · a5c9c27 · prod". */
export const buildLabel = `v${buildInfo.version}${buildInfo.dirty ? '-dirty' : ''} · ${buildInfo.commit} · ${buildInfo.env}`;

/** true si el build no es de produccion (QAS / local). */
export const isQas = buildInfo.env !== 'prod';
