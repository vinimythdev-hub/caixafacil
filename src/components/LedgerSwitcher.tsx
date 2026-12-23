import { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown, LayoutGrid, Plus, Settings2 } from 'lucide-react';
import type { LedgerItem } from '../domain/api';

const LEDGER_ACCENT_PALETTE = [
  '#06525c', // Teal principal (Operate)
  '#0369a1', // Azul petróleo
  '#b45309', // Âmbar escuro
  '#15803d', // Verde folha
  '#334155', // Ardósia
] as const;

function getLedgerAccentColor(ledgerId: string): string {
  if (!ledgerId || ledgerId === 'ledger-principal') {
    return LEDGER_ACCENT_PALETTE[0];
  }
  let hash = 0;
  for (let i = 0; i < ledgerId.length; i += 1) {
    hash = (hash * 31 + ledgerId.charCodeAt(i)) >>> 0;
  }
  return LEDGER_ACCENT_PALETTE[hash % LEDGER_ACCENT_PALETTE.length];
}

interface LedgerSwitcherProps {
  ledgers: LedgerItem[];
  activeLedgerId: string | null;
  isOverviewActive: boolean;
  isAdmin: boolean;
  compact?: boolean;
  switching?: boolean;
  onSelectLedger: (ledgerId: string) => void;
  onSelectOverview: () => void;
  onNewLedger?: () => void;
  onEditActiveLedger?: (ledger: LedgerItem) => void;
}

export function LedgerSwitcher({
  ledgers,
  activeLedgerId,
  isOverviewActive,
  isAdmin,
  compact = false,
  switching = false,
  onSelectLedger,
  onSelectOverview,
  onNewLedger,
  onEditActiveLedger,
}: LedgerSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeLedger = ledgers.find((l) => l.id === activeLedgerId) ?? ledgers[0] ?? null;
  const activeLedgers = ledgers.filter((l) => !l.archived);
  const archivedLedgers = ledgers.filter((l) => l.archived);
  const hasMultipleLedgers = ledgers.length > 1;
  const activeAccent = activeLedger ? getLedgerAccentColor(activeLedger.id) : LEDGER_ACCENT_PALETTE[0];

  // Operador comum com apenas 1 caderneta vê identificação limpa sem dropdown desnecessário
  if (!isAdmin && ledgers.length <= 1) {
    if (!activeLedger) return null;
    return (
      <div
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
          compact ? 'w-full justify-start bg-white' : 'bg-[#f7f9f8]'
        }`}
        style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
        title={`Caderneta ativa: ${activeLedger.name}`}
      >
        <BookOpen className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--p-action)' }} />
        <span className="truncate">{activeLedger.name}</span>
      </div>
    );
  }

  const label = isOverviewActive
    ? 'Todas as Cadernetas'
    : activeLedger?.name ?? 'Selecionar Caderneta';

  return (
    <div ref={containerRef} className={`relative ${compact ? 'w-full' : 'shrink-0'}`}>
      <button
        type="button"
        disabled={switching}
        aria-busy={switching}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Caderneta ativa: ${label}`}
        className={`ui-transition inline-flex min-h-10 items-center justify-between gap-2 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.99] disabled:cursor-wait disabled:opacity-65 ${
          compact ? 'w-full' : 'max-w-[260px]'
        }`}
        style={{
          borderColor: open || isOverviewActive ? 'var(--p-action)' : 'var(--p-border-strong)',
          backgroundColor: isOverviewActive ? 'var(--p-surface)' : '#ffffff',
          color: 'var(--p-ink-strong)',
        }}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {isOverviewActive ? (
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--p-action)' }} />
          ) : (
            <>
              {hasMultipleLedgers && (
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: activeAccent }}
                />
              )}
              <BookOpen className="h-3.5 w-3.5 shrink-0" style={{ color: hasMultipleLedgers ? activeAccent : 'var(--p-action)' }} />
            </>
          )}
          <span className="truncate">{switching ? 'Carregando...' : label}</span>
          {!isOverviewActive && activeLedger?.archived && (
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
              style={{ backgroundColor: 'var(--p-warn-bg)', color: 'var(--p-warn-ink)' }}
            >
              Arquivada
            </span>
          )}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--p-muted)' }}
        />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute z-40 mt-1.5 w-72 overflow-hidden rounded-xl border bg-white shadow-lg ${
            compact ? 'right-0 left-0 w-full' : 'right-0'
          }`}
          style={{ borderColor: 'var(--p-border-strong)' }}
        >
          {isAdmin && (
            <div className="border-b p-1.5" style={{ borderColor: 'var(--p-border)' }}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onSelectOverview();
                }}
                className="ui-transition flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{
                  backgroundColor: isOverviewActive ? 'var(--p-surface)' : 'transparent',
                  color: 'var(--p-ink-strong)',
                }}
              >
                <span className="flex items-center gap-2">
                  <LayoutGrid className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                  <span>Visão Geral (Todas)</span>
                </span>
                {isOverviewActive && <Check className="h-4 w-4" style={{ color: 'var(--p-action)' }} />}
              </button>
            </div>
          )}

          <div className="max-h-64 overflow-y-auto p-1.5">
            <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--p-muted)' }}>
              Cadernetas Ativas ({activeLedgers.length})
            </div>
            {activeLedgers.map((l) => {
              const selected = !isOverviewActive && l.id === activeLedger?.id;
              const accent = getLedgerAccentColor(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onSelectLedger(l.id);
                  }}
                  className="ui-transition flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[#f7f9f8]"
                  style={{
                    backgroundColor: selected ? 'var(--p-surface)' : 'transparent',
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {hasMultipleLedgers && (
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: accent }}
                      />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                        {l.name}
                      </span>
                      {(l.ownerDisplayName || l.ownerUsername) && (
                        <span className="block truncate text-[11px]" style={{ color: 'var(--p-muted)' }}>
                          Resp.: {l.ownerDisplayName || `@${l.ownerUsername}`}
                        </span>
                      )}
                    </span>
                  </span>
                  {selected && <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--p-action)' }} />}
                </button>
              );
            })}

            {archivedLedgers.length > 0 && (
              <>
                <div className="mt-1.5 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--p-muted)' }}>
                  Arquivadas ({archivedLedgers.length})
                </div>
                {archivedLedgers.map((l) => {
                  const selected = !isOverviewActive && l.id === activeLedger?.id;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false);
                        onSelectLedger(l.id);
                      }}
                      className="ui-transition flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left opacity-80 hover:bg-[#f7f9f8]"
                      style={{
                        backgroundColor: selected ? 'var(--p-surface)' : 'transparent',
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          {l.name}
                        </span>
                        <span className="block text-[10px]" style={{ color: 'var(--p-warn-ink)' }}>
                          Somente leitura
                        </span>
                      </span>
                      {selected && <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--p-action)' }} />}
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {isAdmin && (onNewLedger || (onEditActiveLedger && activeLedger && !isOverviewActive)) && (
            <div className="space-y-1 border-t p-1.5" style={{ borderColor: 'var(--p-border)', backgroundColor: 'var(--p-bg)' }}>
              {onEditActiveLedger && activeLedger && !isOverviewActive && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onEditActiveLedger(activeLedger);
                  }}
                  className="ui-transition flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold hover:bg-white"
                  style={{ color: 'var(--p-ink-strong)' }}
                >
                  <Settings2 className="h-3.5 w-3.5" style={{ color: 'var(--p-action)' }} />
                  <span>Configurar esta Caderneta</span>
                </button>
              )}
              {onNewLedger && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onNewLedger();
                  }}
                  className="ui-transition flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold hover:bg-white"
                  style={{ color: 'var(--p-action)' }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Nova Caderneta</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
