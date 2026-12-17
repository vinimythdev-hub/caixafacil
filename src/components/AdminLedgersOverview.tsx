import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  fetchAdminLedgersSummary,
  fetchAdminUsers,
  type AdminUserItem,
  type LedgerItem,
  type LedgerOverviewTotals,
  type LedgerSummaryItem,
} from '../domain/api';
import { getTodayISO } from '../domain/finance';
import { formatBRL, formatCompetenciaLabel, formatPhoneBR } from '../domain/format';

interface AdminLedgersOverviewProps {
  competencia: string;
  ocultarValores: boolean;
  refreshKey: number;
  activeLedgerId?: string | null;
  embedded?: boolean;
  onOpenLedger: (ledgerId: string, initialSearchTerm?: string) => Promise<void> | void;
  onNewLedger: () => void;
  onEditLedger: (ledger: LedgerItem, users: AdminUserItem[]) => void;
}

export function AdminLedgersOverview({
  competencia,
  ocultarValores,
  refreshKey,
  activeLedgerId = null,
  embedded = false,
  onOpenLedger,
  onNewLedger,
  onEditLedger,
}: AdminLedgersOverviewProps) {
  const [items, setItems] = useState<LedgerSummaryItem[]>([]);
  const [totals, setTotals] = useState<LedgerOverviewTotals | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [buscaGlobal, setBuscaGlobal] = useState('');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErro('');
    try {
      const [summaryRes, usersRes] = await Promise.all([
        fetchAdminLedgersSummary({
          competencia,
          hoje: getTodayISO(),
          includeArchived,
        }),
        fetchAdminUsers(),
      ]);
      setItems(summaryRes.ledgers);
      setTotals(summaryRes.totals);
      setUsers(usersRes.users);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao carregar visão geral das cadernetas.');
    } finally {
      setLoading(false);
    }
  }, [competencia, includeArchived]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, refreshKey]);

  const globalClientMatches = useMemo(() => {
    const q = buscaGlobal.trim().toLowerCase();
    const digits = buscaGlobal.replace(/\D/g, '');
    if (!q) return [];
    const results: {
      ledgerId: string;
      ledgerName: string;
      archived: boolean;
      clienteId: string;
      nome: string;
      telefone: string;
    }[] = [];

    for (const l of items) {
      for (const c of l.clientsPreview) {
        const hitName = c.nome.toLowerCase().includes(q);
        const hitPhone = digits.length >= 2 && c.telefone.includes(digits);
        if (hitName || hitPhone) {
          results.push({
            ledgerId: l.id,
            ledgerName: l.name,
            archived: l.archived,
            clienteId: c.id,
            nome: c.nome,
            telefone: c.telefone,
          });
        }
      }
    }
    return results.slice(0, 20);
  }, [items, buscaGlobal]);

  const compLabel = formatCompetenciaLabel(competencia);

  const toLedgerItem = (s: LedgerSummaryItem): LedgerItem => ({
    id: s.id,
    name: s.name,
    ownerUserId: s.ownerUserId,
    ownerUsername: s.ownerUsername,
    ownerDisplayName: s.ownerDisplayName,
    revision: s.revision,
    archived: s.archived,
    createdAt: s.updatedAt,
    updatedAt: s.updatedAt,
  });

  return (
    <div className="space-y-5">
      {/* Cabeçalho da Visão Geral */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {embedded ? (
            <h2 className="text-lg font-bold tracking-tight sm:text-xl" style={{ color: 'var(--p-ink-strong)' }}>
              Todas as Cadernetas — Visão Consolidada
            </h2>
          ) : (
            <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--p-ink-strong)' }}>
              Todas as Cadernetas — Visão Consolidada
            </h1>
          )}
          <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
            Competência: <strong>{compLabel}</strong> • Acompanhe o total geral e abra qualquer caderneta individual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-white px-3 py-2 text-xs font-semibold"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
          >
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="h-4 w-4 accent-[#06525c]"
            />
            <span>Mostrar arquivadas</span>
          </label>

          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={loading}
            className="ui-transition inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee] disabled:opacity-60"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={onNewLedger}
            className="ui-transition inline-flex min-h-11 items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold active:scale-[0.98]"
            style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
          >
            <Plus className="h-4 w-4" />
            <span>Nova Caderneta</span>
          </button>
        </div>
      </div>

      {erro && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border px-4 py-3 text-sm"
          style={{
            backgroundColor: 'var(--p-danger-bg)',
            borderColor: 'var(--p-danger-border)',
            color: 'var(--p-danger-ink)',
          }}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      {/* Busca global de clientes entre todas as cadernetas */}
      <section aria-label="Busca global de cliente" className="space-y-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--p-muted)' }}
          />
          <input
            type="search"
            value={buscaGlobal}
            onChange={(e) => setBuscaGlobal(e.target.value)}
            placeholder="Buscar cliente em todas as cadernetas (nome ou telefone)..."
            aria-label="Buscar cliente em todas as cadernetas"
            className="min-h-11 w-full rounded-xl border bg-white py-2.5 pr-10 pl-10 text-base sm:text-sm"
            style={{ borderColor: 'var(--p-border-strong)' }}
          />
          {buscaGlobal && (
            <button
              type="button"
              onClick={() => setBuscaGlobal('')}
              aria-label="Limpar busca global"
              className="absolute top-1/2 right-2.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md hover:bg-[#ebf0ee]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {buscaGlobal.trim() && (
          <div className="rounded-xl border bg-white p-3" style={{ borderColor: 'var(--p-border-strong)' }}>
            <p className="mb-2 text-xs font-semibold" style={{ color: 'var(--p-muted)' }}>
              {globalClientMatches.length === 0
                ? 'Nenhum cliente encontrado com esse termo nas cadernetas carregadas.'
                : `${globalClientMatches.length} cliente(s) encontrado(s) entre as cadernetas:`}
            </p>
            {globalClientMatches.length > 0 && (
              <div className="divide-y" style={{ borderColor: 'var(--p-border)' }}>
                {globalClientMatches.map((m) => (
                  <div key={`${m.ledgerId}:${m.clienteId}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <span className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                        {m.nome}
                      </span>
                      <span className="tabular-nums ml-2 text-xs" style={{ color: 'var(--p-muted)' }}>
                        {m.telefone ? formatPhoneBR(m.telefone) : 'Sem telefone'}
                      </span>
                      <span
                        className="ml-2 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border-strong)' }}
                      >
                        {m.ledgerName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onOpenLedger(m.ledgerId, m.nome)}
                      className="ui-transition inline-flex min-h-9 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      <span>Abrir Caderneta</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4 KPIs Consolidados (somente cadernetas ativas) */}
      {totals && (
        <section aria-label="Totais consolidados das cadernetas" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
            <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
              Total Emprestado (Geral)
            </span>
            <p className="tabular-nums mt-1 text-lg font-bold tracking-tight md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
              {formatBRL(totals.totalEmprestado, ocultarValores)}
            </p>
            <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
              {totals.ledgersAtivas} {totals.ledgersAtivas === 1 ? 'caderneta ativa' : 'cadernetas ativas'} • {totals.ativosCount} contratos
            </p>
          </div>

          <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
            <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
              Juros Previstos ({compLabel})
            </span>
            <p className="tabular-nums mt-1 text-lg font-bold tracking-tight md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
              {formatBRL(totals.jurosPrevistosMes, ocultarValores)}
            </p>
            <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
              {totals.clientesCount} clientes cadastrados
            </p>
          </div>

          <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
            <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
              Juros Recebidos ({compLabel})
            </span>
            <p className="tabular-nums mt-1 text-lg font-bold tracking-tight md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-success-ink)' }}>
              {formatBRL(totals.jurosRecebidosMes, ocultarValores)}
            </p>
            <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
              Falta receber: {formatBRL(totals.faltaReceberMes, ocultarValores)}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
            <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
              Em Atraso ({compLabel})
            </span>
            <p
              className="tabular-nums mt-1 text-lg font-bold tracking-tight md:mt-1.5 md:text-2xl"
              style={{ color: totals.atrasadosCount > 0 ? 'var(--p-danger-ink)' : 'var(--p-ink-strong)' }}
            >
              {formatBRL(totals.jurosAtrasadosMes, ocultarValores)}
            </p>
            <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
              {totals.atrasadosCount} em atraso • {totals.venceHojeCount} vencem hoje
            </p>
          </div>
        </section>
      )}

      {/* Lista / Grade de Cadernetas */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-xl border bg-white p-4" style={{ borderColor: 'var(--p-border)' }} />
          ))}
        </div>
      ) : (
        <section aria-label="Lista de cadernetas" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((item) => {
            const ownerLabel = item.ownerDisplayName
              ? `${item.ownerDisplayName} (@${item.ownerUsername})`
              : item.ownerUsername
                ? `@${item.ownerUsername}`
                : 'Sem responsável fixo';
            return (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-xl border bg-white p-4 sm:p-5"
                style={{
                  borderColor: item.archived ? 'var(--p-border)' : 'var(--p-border-strong)',
                  opacity: item.archived ? 0.8 : 1,
                }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <BookOpen className="h-4 w-4 shrink-0" style={{ color: 'var(--p-action)' }} />
                      <h3 className="truncate text-base font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                        {item.name}
                      </h3>
                      {activeLedgerId === item.id && (
                        <span
                          className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: 'var(--p-surface)',
                            borderColor: 'var(--p-border-strong)',
                            color: 'var(--p-ink-strong)',
                          }}
                        >
                          Aberta agora
                        </span>
                      )}
                      {item.archived && (
                        <span
                          className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: 'var(--p-warn-bg)',
                            borderColor: 'var(--p-warn-border)',
                            color: 'var(--p-warn-ink)',
                          }}
                        >
                          Arquivada
                        </span>
                      )}
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs" style={{ color: 'var(--p-muted)' }}>
                      <Users className="h-3.5 w-3.5" />
                      <span>{ownerLabel}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEditLedger(toLedgerItem(item), users)}
                      aria-label={`Editar ${item.name}`}
                      className="ui-transition inline-flex min-h-10 items-center gap-1 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onOpenLedger(item.id)}
                      className="ui-transition inline-flex min-h-10 items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold active:scale-[0.98]"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      <span>Abrir</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 sm:grid-cols-2 xl:grid-cols-4" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
                  <div>
                    <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                      Emprestado
                    </span>
                    <span className="tabular-nums text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                      {formatBRL(item.summary.totalEmprestado, ocultarValores)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                      Previsto/Mês
                    </span>
                    <span className="tabular-nums text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                      {formatBRL(item.summary.jurosPrevistosMes, ocultarValores)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                      Recebido
                    </span>
                    <span className="tabular-nums text-sm font-bold" style={{ color: 'var(--p-success-ink)' }}>
                      {formatBRL(item.summary.jurosRecebidosMes, ocultarValores)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                      Atrasado
                    </span>
                    <span
                      className="tabular-nums text-sm font-bold"
                      style={{ color: item.summary.atrasadosCount > 0 ? 'var(--p-danger-ink)' : 'var(--p-ink-strong)' }}
                    >
                      {formatBRL(item.summary.jurosAtrasadosMes, ocultarValores)}
                    </span>
                  </div>
                </div>

                <div className="tabular-nums flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--p-muted)' }}>
                  <span>
                    {item.summary.clientesCount} clientes • {item.summary.ativosCount} contratos ativos • {item.summary.pagosCount} pagos
                  </span>
                  {item.summary.atrasadosCount > 0 ? (
                    <span className="font-semibold" style={{ color: 'var(--p-danger-ink)' }}>
                      {item.summary.atrasadosCount} em atraso
                    </span>
                  ) : item.summary.venceHojeCount > 0 ? (
                    <span className="font-semibold" style={{ color: 'var(--p-warn-ink)' }}>
                      {item.summary.venceHojeCount} vencem hoje
                    </span>
                  ) : (
                    <span className="font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                      Em dia
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
