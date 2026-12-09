# Versiones y entornos

Version = `package.json` + tag git `vX.Y.Z`. Cada build se sella con version, commit
y entorno en `build-info.json`.

## Donde se ve

| Lugar | Que muestra |
| --- | --- |
| Sidebar (pie) | `v1.0.0 · a5c9c27 · prod` |
| `GET /api/health` | `build: { version, commit, env, dirty, builtAt }` |
| Log del deploy | version publicada y confirmacion del servidor |

## Entornos

- **QAS** = maquina local (`pnpm dev:all`). `env=qas`.
- **PROD** = Setebos (`pnpm deploy:setebos`). `env=prod`.

## Publicar una version

```bash
pnpm release patch      # 1.0.0 -> 1.0.1
pnpm release minor      # 1.0.1 -> 1.1.0
pnpm release major      # 1.1.0 -> 2.0.0
```

Crea el commit `chore(release): vX.Y.Z`, el tag anotado y pushea ambos.
Flags: `--no-push`, `--dry-run`.

Despues: `pnpm deploy:setebos`. El deploy sella `POST_ENV=prod`, `POST_VERSION` y
`POST_COMMIT`, y aborta si `/api/health` no reporta la misma version y commit.

## Tag retroactivo

Si una version ya esta en produccion sin tag, crear el tag sobre el commit desplegado:

```bash
git tag -a v1.0.0 <commit> -m "POST v1.0.0"
git push origin v1.0.0
```

## Archivos

- `scripts/build-info.mjs` — calcula y escribe `build-info.json` (ignorado por git).
- `scripts/release.mjs` — bump semver + commit + tag + push.
- `server/build-info.js` — lee el sello para `/api/health`.
- `vite.config.ts` — inyecta `__APP_*` en el bundle.
- `src/lib/build-info.ts` — expone `buildInfo` / `buildLabel` a la UI.
