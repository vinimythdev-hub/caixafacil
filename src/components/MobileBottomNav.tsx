import { Archive, CalendarDays, LayoutGrid, Users, Wallet } from 'lucide-react';

export type AbaAtivaMobile = 'agenda' | 'clientes' | 'financeiro' | 'quitados' | 'termos' | 'imprimir' | 'admin';

interface MobileBottomNavProps {
  aba: AbaAtivaMobile;
  menuOpen: boolean;
  pendentesCount: number;
  canViewTotals?: boolean;
  onSelectAba: (aba: 'agenda' | 'clientes' | 'financeiro' | 'quitados') => void;
  onOpenMenu: () => void;
}

export function MobileBottomNav({
  aba,
  menuOpen,
  pendentesCount,
  canViewTotals = true,
  onSelectAba,
  onOpenMenu,
}: MobileBottomNavProps) {
  const isMaisActive =
    menuOpen ||
    aba === 'termos' ||
    aba === 'imprimir' ||
    aba === 'admin' ||
    (canViewTotals ? aba === 'quitados' : aba === 'financeiro');

  return (
    <nav
      aria-label="Navegação inferior"
      className="no-print fixed inset-x-0 bottom-0 z-30 border-t bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      style={{ borderColor: 'var(--p-border-strong)' }}
    >
      <div className="grid grid-cols-4 gap-1 px-2 py-1.5">
        <button
          type="button"
          onClick={() => onSelectAba('agenda')}
          aria-current={!menuOpen && aba === 'agenda' ? 'page' : undefined}
          className="ui-transition relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold active:scale-[0.97]"
          style={{
            backgroundColor: !menuOpen && aba === 'agenda' ? 'var(--p-surface)' : 'transparent',
            color: !menuOpen && aba === 'agenda' ? 'var(--p-ink-strong)' : 'var(--p-muted)',
          }}
        >
          <span className="relative inline-flex">
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
            {pendentesCount > 0 && (
              <span
                className="tabular-nums absolute -top-1 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold"
                style={{ backgroundColor: 'var(--p-warn-bg)', color: 'var(--p-warn-ink)', border: '1px solid var(--p-warn-border)' }}
              >
                {pendentesCount > 99 ? '99+' : pendentesCount}
              </span>
            )}
          </span>
          <span>Agenda</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectAba('clientes')}
          aria-current={!menuOpen && aba === 'clientes' ? 'page' : undefined}
          className="ui-transition flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold active:scale-[0.97]"
          style={{
            backgroundColor: !menuOpen && aba === 'clientes' ? 'var(--p-surface)' : 'transparent',
            color: !menuOpen && aba === 'clientes' ? 'var(--p-ink-strong)' : 'var(--p-muted)',
          }}
        >
          <Users className="h-5 w-5" aria-hidden="true" />
          <span>Clientes</span>
        </button>

        {canViewTotals ? (
          <button
            type="button"
            onClick={() => onSelectAba('financeiro')}
            aria-current={!menuOpen && aba === 'financeiro' ? 'page' : undefined}
            className="ui-transition flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold active:scale-[0.97]"
            style={{
              backgroundColor: !menuOpen && aba === 'financeiro' ? 'var(--p-surface)' : 'transparent',
              color: !menuOpen && aba === 'financeiro' ? 'var(--p-ink-strong)' : 'var(--p-muted)',
            }}
          >
            <Wallet className="h-5 w-5" aria-hidden="true" />
            <span>Financeiro</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSelectAba('quitados')}
            aria-current={!menuOpen && aba === 'quitados' ? 'page' : undefined}
            className="ui-transition flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold active:scale-[0.97]"
            style={{
              backgroundColor: !menuOpen && aba === 'quitados' ? 'var(--p-surface)' : 'transparent',
              color: !menuOpen && aba === 'quitados' ? 'var(--p-ink-strong)' : 'var(--p-muted)',
            }}
          >
            <Archive className="h-5 w-5" aria-hidden="true" />
            <span>Quitados</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenMenu}
          aria-expanded={menuOpen}
          aria-label="Mais opções do sistema"
          className="ui-transition flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold active:scale-[0.97]"
          style={{
            backgroundColor: isMaisActive ? 'var(--p-surface)' : 'transparent',
            color: isMaisActive ? 'var(--p-ink-strong)' : 'var(--p-muted)',
          }}
        >
          <LayoutGrid className="h-5 w-5" aria-hidden="true" />
          <span>Mais</span>
        </button>
      </div>
    </nav>
  );
}
