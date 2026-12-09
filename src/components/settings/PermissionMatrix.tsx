import React, { useMemo, useState } from 'react';
import { Check, ChevronRight, Lock, Minus } from 'lucide-react';

export interface PermissionDef {
  code: string;
  label: string;
  description: string | null;
  module: string;
  section: string;
  action: string;
  is_active: boolean;
}

const MODULE_LABELS: Record<string, string> = {
  monitoring: 'Monitoreo',
  topology: 'Topología',
  catalog: 'Catálogo',
  settings: 'Configuración',
  users: 'Usuarios',
  permissions: 'Permisos',
  audit: 'Auditoría',
};

const moduleLabel = (module: string): string => MODULE_LABELS[module] ?? module;

interface PermissionMatrixProps {
  permissions: PermissionDef[];
  selected: string[];
  onChange: (codes: string[]) => void;
  disabled?: boolean;
  inheritedAll?: boolean;
  disabledReason?: string;
}

export const PermissionMatrix: React.FC<PermissionMatrixProps> = ({
  permissions,
  selected,
  onChange,
  disabled = false,
  inheritedAll = false,
  disabledReason,
}) => {
  // Todos los grupos arrancan colapsados; el estado se guarda por modulo.
  const [openModules, setOpenModules] = useState<Set<string>>(() => new Set());

  const toggleOpen = (module: string) => {
    setOpenModules((prev) => {
      const next = new Set(prev);
      if (next.has(module)) next.delete(module);
      else next.add(module);
      return next;
    });
  };

  const groups = useMemo(() => {
    const byModule = new Map<string, PermissionDef[]>();
    for (const perm of permissions) {
      if (!perm.is_active && !selected.includes(perm.code)) continue;
      const list = byModule.get(perm.module) ?? [];
      list.push(perm);
      byModule.set(perm.module, list);
    }
    return [...byModule.entries()]
      .sort((a, b) => moduleLabel(a[0]).localeCompare(moduleLabel(b[0])))
      .map(([module, list]) => ({
        module,
        label: moduleLabel(module),
        permissions: [...list].sort((a, b) =>
          (a.section + a.code).localeCompare(b.section + b.code)
        ),
      }));
  }, [permissions, selected]);

  const isChecked = (code: string): boolean => inheritedAll || selected.includes(code);

  const toggleOne = (code: string) => {
    if (disabled) return;
    if (selected.includes(code)) onChange(selected.filter((c) => c !== code));
    else onChange([...selected, code]);
  };

  const toggleModule = (module: string) => {
    if (disabled) return;
    const codes = groups.find((g) => g.module === module)?.permissions.map((p) => p.code) ?? [];
    const allSelected = codes.every((c) => selected.includes(c));
    if (allSelected) onChange(selected.filter((c) => !codes.includes(c)));
    else onChange([...new Set([...selected, ...codes])]);
  };

  if (disabled && disabledReason) {
    return (
      <div className="theme-surface-subtle px-3.5 py-2.5 text-[11px] leading-snug theme-text-muted flex items-center gap-2">
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span>{disabledReason}</span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {groups.map((group) => {
        const codes = group.permissions.map((p) => p.code);
        const allSelected = inheritedAll || codes.every((c) => selected.includes(c));
        const someSelected = !allSelected && codes.some((c) => selected.includes(c));
        const isOpen = openModules.has(group.module);
        return (
          <div key={group.module} className="theme-card overflow-hidden">
            <div className="flex items-center gap-2 px-3.5 py-2.5 theme-surface-subtle">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  toggleModule(group.module);
                }}
                disabled={disabled || inheritedAll}
                aria-label={
                  (allSelected ? 'Quitar todos los permisos de ' : 'Seleccionar todos los permisos de ') +
                  group.label
                }
                aria-pressed={allSelected}
                className={
                  'w-4 h-4 shrink-0 flex items-center justify-center border cursor-pointer disabled:cursor-not-allowed ' +
                  (allSelected
                    ? 'theme-pill-accent border-transparent'
                    : someSelected
                      ? 'theme-text-accent border-current'
                      : 'border-current theme-text-muted')
                }
                style={{ borderRadius: 4 }}
              >
                {allSelected ? (
                  <Check className="w-3 h-3" />
                ) : someSelected ? (
                  <Minus className="w-3 h-3" />
                ) : null}
              </button>
              <button
                type="button"
                onClick={() => toggleOpen(group.module)}
                aria-expanded={isOpen}
                className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-90 transition-opacity"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <ChevronRight
                    className={
                      'w-3.5 h-3.5 shrink-0 theme-text-muted transition-transform duration-200 ' +
                      (isOpen ? 'rotate-90' : '')
                    }
                  />
                  <span className="text-[11px] font-mono uppercase tracking-widest font-semibold theme-text-primary truncate">
                    {group.label}
                  </span>
                </span>
                <span className="text-[10px] font-mono theme-text-muted shrink-0">
                  {codes.filter((c) => isChecked(c)).length}/{codes.length}
                </span>
              </button>
            </div>

            <div
              className={
                'grid transition-[grid-template-rows] duration-200 ease-out ' +
                (isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')
              }
            >
              <div className="overflow-hidden">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-px">
                  {group.permissions.map((perm) => {
                    const checked = isChecked(perm.code);
                    return (
                      <label
                        key={perm.code}
                        className={
                          'flex items-start gap-2.5 px-3.5 py-2.5 transition-colors ' +
                          (disabled || inheritedAll ? 'cursor-default' : 'cursor-pointer hover:opacity-90')
                        }
                        title={perm.description ?? perm.code}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-[var(--accent-primary)]"
                          checked={checked}
                          disabled={disabled || inheritedAll}
                          onChange={() => toggleOne(perm.code)}
                        />
                        <span className="min-w-0">
                          <span className="block text-[11px] font-medium theme-text-primary leading-tight">
                            {perm.label}
                          </span>
                          <span className="block text-[10px] font-mono theme-text-muted truncate">
                            {perm.code}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
