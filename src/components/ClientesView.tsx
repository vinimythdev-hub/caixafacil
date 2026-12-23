import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, MessageCircle, Phone, Plus, QrCode, Search, Copy, X } from 'lucide-react';
import type { StorageMode } from '../domain/api';
import { avaliarPontualidadeCliente, interpolarMensagemDividaFixa, isDividaFixa } from '../domain/finance';
import { buildWhatsAppUrl, formatBRL, formatDateBR, formatPhoneBR } from '../domain/format';
import type { Cliente, Emprestimo } from '../domain/types';
import { ClientPortalShareCard } from './ClientPortalShareCard';

interface ClientesViewProps {
  clientes: Cliente[];
  emprestimos: Emprestimo[];
  ocultarValores: boolean;
  canCreateLoan?: boolean;
  canManagePortal?: boolean;
  storageMode?: StorageMode;
  ledgerId?: string | null;
  pixEnabled?: boolean;
  defaultRequireLast4?: boolean;
  onNovoParaCliente: (clienteId: string) => void;
  onAbrirEmprestimo: (emprestimoId: string) => void;
}

type FiltroClientes = 'todos' | 'atrasado_agora' | 'pontual' | 'divida_fixa' | 'sem_telefone';
type OrdenacaoClientes = 'nome' | 'capital';

export function ClientesView({
  clientes,
  emprestimos,
  ocultarValores,
  canCreateLoan = true,
  canManagePortal = true,
  storageMode = 'browser-local',
  ledgerId = null,
  pixEnabled = false,
  defaultRequireLast4 = true,
  onNovoParaCliente,
  onAbrirEmprestimo,
}: ClientesViewProps) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroClientes>('todos');
  const [ordenacao, setOrdenacao] = useState<OrdenacaoClientes>('nome');
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [portalCliente, setPortalCliente] = useState<Cliente | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const clientesEnriquecidos = useMemo(() => {
    return clientes.map((cli) => {
      const doCliente = emprestimos.filter((e) => e.clienteId === cli.id);
      const ativos = doCliente.filter((e) => e.status === 'ativo');
      const totalAtivo = ativos.reduce((acc, cur) => acc + cur.valorEmprestado, 0);
      const temDividaFixaAtiva = ativos.some((e) => isDividaFixa(e));
      const pont = avaliarPontualidadeCliente(cli.id, emprestimos);
      return { cli, doCliente, ativos, totalAtivo, temDividaFixaAtiva, pont };
    });
  }, [clientes, emprestimos]);

  const contagensFiltro = useMemo(() => {
    let atrasados = 0;
    let pontuais = 0;
    let dividaFixa = 0;
    let semTel = 0;
    for (const item of clientesEnriquecidos) {
      if (item.pont.nivel === 'atrasado_agora') atrasados += 1;
      if (item.pont.nivel === 'pontual') pontuais += 1;
      if (item.temDividaFixaAtiva) dividaFixa += 1;
      if (!item.cli.telefone.trim()) semTel += 1;
    }
    return {
      todos: clientesEnriquecidos.length,
      atrasado_agora: atrasados,
      pontual: pontuais,
      divida_fixa: dividaFixa,
      sem_telefone: semTel,
    };
  }, [clientesEnriquecidos]);

  const termo = busca.trim().toLowerCase();
  const termoDigitos = busca.replace(/\D/g, '');
  const filtrados = useMemo(() => {
    const base = clientesEnriquecidos.filter(({ cli, pont, temDividaFixaAtiva }) => {
      if (filtro === 'atrasado_agora' && pont.nivel !== 'atrasado_agora') return false;
      if (filtro === 'pontual' && pont.nivel !== 'pontual') return false;
      if (filtro === 'divida_fixa' && !temDividaFixaAtiva) return false;
      if (filtro === 'sem_telefone' && cli.telefone.trim() !== '') return false;
      if (!termo) return true;
      return (
        cli.nome.toLowerCase().includes(termo) ||
        (cli.referencia ?? '').toLowerCase().includes(termo) ||
        (termoDigitos.length >= 2 && cli.telefone.includes(termoDigitos))
      );
    });

    base.sort((a, b) => {
      if (ordenacao === 'capital' && b.totalAtivo !== a.totalAtivo) {
        return b.totalAtivo - a.totalAtivo;
      }
      return a.cli.nome.localeCompare(b.cli.nome, 'pt-BR');
    });
    return base;
  }, [clientesEnriquecidos, filtro, termo, termoDigitos, ordenacao]);

  const handleCopy = async (id: string, tel: string) => {
    const formatted = formatPhoneBR(tel);
    if (!formatted) return;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiadoId(id);
      setTimeout(() => setCopiadoId(null), 1800);
    } catch {
      // ignora
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
            Lista de Clientes
          </h2>
          <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
            Telefones sempre à mão para ligar ou chamar no WhatsApp.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--p-muted)' }}
            />
            <input
              ref={searchInputRef}
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar nome, apelido ou telefone..."
              aria-label="Buscar cliente"
              className="min-h-11 w-full rounded-lg border bg-white py-2 pr-9 pl-9 text-base sm:text-sm"
              style={{ borderColor: 'var(--p-border-strong)' }}
            />
            {busca ? (
              <button
                type="button"
                onClick={() => setBusca('')}
                aria-label="Limpar busca"
                className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md hover:bg-[#ebf0ee]"
                style={{ color: 'var(--p-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold md:inline-flex"
                style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}
              >
                /
              </kbd>
            )}
          </div>

          <button
            type="button"
            onClick={() => setOrdenacao((o) => (o === 'nome' ? 'capital' : 'nome'))}
            aria-pressed={ordenacao === 'capital'}
            title="Alternar ordenação entre Nome (A–Z) e Maior capital ativo"
            className="ui-transition inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98]"
            style={{
              borderColor: ordenacao === 'capital' ? 'var(--p-action)' : 'var(--p-border-strong)',
              backgroundColor: ordenacao === 'capital' ? 'var(--p-surface)' : '#ffffff',
              color: 'var(--p-ink-strong)',
            }}
          >
            <ArrowDownUp className="h-3.5 w-3.5" style={{ color: 'var(--p-action)' }} />
            <span>{ordenacao === 'capital' ? 'Maior capital ativo' : 'Nome (A–Z)'}</span>
          </button>
        </div>
      </div>

      {clientes.length > 0 && (
        <div
          className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0"
          role="group"
          aria-label="Filtrar clientes"
        >
          {(
            [
              { id: 'todos', label: 'Todos', count: contagensFiltro.todos },
              { id: 'atrasado_agora', label: 'Atrasados agora', count: contagensFiltro.atrasado_agora },
              { id: 'pontual', label: 'Pontuais', count: contagensFiltro.pontual },
              { id: 'divida_fixa', label: 'Com dívida fixa', count: contagensFiltro.divida_fixa },
              { id: 'sem_telefone', label: 'Sem telefone', count: contagensFiltro.sem_telefone },
            ] as { id: FiltroClientes; label: string; count: number }[]
          ).map((chip) => {
            const ativo = filtro === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFiltro(chip.id)}
                className="ui-transition tabular-nums inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold active:scale-[0.98]"
                style={{
                  borderColor: ativo ? 'var(--p-action)' : 'var(--p-border-strong)',
                  backgroundColor: ativo ? 'var(--p-action)' : '#ffffff',
                  color: ativo ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                }}
              >
                <span>{chip.label}</span>
                <span className="opacity-80">({chip.count})</span>
              </button>
            );
          })}
        </div>
      )}

      {filtrados.length === 0 ? (
        <div
          className="rounded-xl border p-8 text-center"
          style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border)' }}
        >
          <p className="text-base font-medium" style={{ color: 'var(--p-ink-strong)' }}>
            {clientes.length === 0 ? 'Nenhum cliente cadastrado ainda.' : 'Nenhum cliente encontrado para esse filtro.'}
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--p-muted)' }}>
            {clientes.length === 0
              ? 'Ao cadastrar um novo empréstimo, o cliente aparece aqui automaticamente.'
              : 'Limpe os filtros ou ajuste sua busca para visualizar os clientes.'}
          </p>
          {clientes.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setBusca('');
                setFiltro('todos');
              }}
              className="ui-transition mt-3 min-h-10 rounded-lg border bg-white px-4 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtrados.map(({ cli, doCliente, ativos, totalAtivo, pont }) => {
            const quitados = doCliente.filter((e) => e.status === 'quitado');
            const totalJuro = ativos.reduce((acc, cur) => acc + (isDividaFixa(cur) ? 0 : cur.juroMensalValor), 0);
            const somenteDividaFixa = ativos.length > 0 && ativos.every((e) => isDividaFixa(e));
            const temDividaFixa = ativos.some((e) => isDividaFixa(e));
            const waText =
              somenteDividaFixa && ativos[0]
                ? interpolarMensagemDividaFixa({
                    nome: cli.nome,
                    restanteFormatado: formatBRL(totalAtivo, false),
                    dataCombinadaFormatada: ativos[0].dataVencimentoCombinada
                      ? formatDateBR(ativos[0].dataVencimentoCombinada)
                      : undefined,
                  })
                : `Olá, ${cli.nome}! Tudo bem?`;
            const waUrl = buildWhatsAppUrl(cli.telefone, waText);
            const pontStyle =
              pont.nivel === 'pontual'
                ? { bg: 'var(--p-success-bg)', border: 'var(--p-success-border)', color: 'var(--p-success-ink)' }
                : pont.nivel === 'atrasado_agora'
                  ? { bg: 'var(--p-danger-bg)', border: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }
                  : pont.nivel === 'oscilante'
                    ? { bg: 'var(--p-warn-bg)', border: 'var(--p-warn-border)', color: 'var(--p-warn-ink)' }
                    : { bg: 'var(--p-bg)', border: 'var(--p-border)', color: 'var(--p-muted)' };

            return (
              <article
                key={cli.id}
                className="flex flex-col justify-between rounded-xl border bg-white p-4"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                        {cli.nome}
                      </h3>
                      {cli.referencia && (
                        <p className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                          Ref.: {cli.referencia}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className="tabular-nums rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          backgroundColor: ativos.length > 0 ? 'var(--p-surface)' : '#f4f4f4',
                          borderColor: 'var(--p-border)',
                          color: 'var(--p-ink)',
                        }}
                      >
                        {ativos.length} {ativos.length === 1 ? 'ativo' : 'ativos'}
                        {quitados.length > 0 ? ` • ${quitados.length} quit.` : ''}
                      </span>
                      {pont.nivel !== 'novo' && (
                        <span
                          title={pont.detalhe}
                          className="tabular-nums rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                          style={{ backgroundColor: pontStyle.bg, borderColor: pontStyle.border, color: pontStyle.color }}
                        >
                          {pont.label}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="tabular-nums inline-flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                      <Phone className="h-3.5 w-3.5" style={{ color: 'var(--p-muted)' }} />
                      {cli.telefone ? formatPhoneBR(cli.telefone) : 'Sem telefone cadastrado'}
                    </span>
                    {cli.telefone && (
                      <button
                        type="button"
                        onClick={() => handleCopy(cli.id, cli.telefone)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium hover:bg-[#ebf0ee]"
                        style={{ borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}
                      >
                        <Copy className="h-3 w-3" />
                        {copiadoId === cli.id ? 'Copiado' : 'Copiar'}
                      </button>
                    )}
                  </div>

                  {ativos.length > 0 && (
                    <div
                      className="tabular-nums mt-3 grid grid-cols-2 gap-2 rounded-lg border p-2.5 text-xs"
                      style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
                    >
                      <div>
                        <span className="block" style={{ color: 'var(--p-muted)' }}>
                          {somenteDividaFixa ? 'Falta quitar' : 'Emprestado'}
                        </span>
                        <strong className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
                          {formatBRL(totalAtivo, ocultarValores)}
                        </strong>
                      </div>
                      <div>
                        <span className="block" style={{ color: 'var(--p-muted)' }}>
                          {somenteDividaFixa ? 'Modalidade' : 'Juro/Mês'}
                        </span>
                        <strong className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
                          {somenteDividaFixa
                            ? 'Sem juros'
                            : temDividaFixa
                              ? `${formatBRL(totalJuro, ocultarValores)} + fixa`
                              : formatBRL(totalJuro, ocultarValores)}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: 'var(--p-border)' }}>
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ui-transition inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                    >
                      <MessageCircle className="h-4 w-4" />
                      WhatsApp
                    </a>
                  )}
                  {ativos[0] && (
                    <button
                      type="button"
                      onClick={() => onAbrirEmprestimo(ativos[0].id)}
                      className="ui-transition inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                    >
                      Ver Contrato
                    </button>
                  )}
                  {canManagePortal && storageMode !== 'browser-local' && (
                    <button
                      type="button"
                      onClick={() => setPortalCliente(cli)}
                      className="ui-transition inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Portal
                    </button>
                  )}
                  {canCreateLoan && (
                    <button
                      type="button"
                      onClick={() => onNovoParaCliente(cli.id)}
                      className="ui-transition inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Novo
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {portalCliente && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-modal-portal-cliente"
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border shadow-xl"
            style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border-strong)' }}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
            >
              <div>
                <h2 id="titulo-modal-portal-cliente" className="text-base font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Portal do Cliente — {portalCliente.nome}
                </h2>
                <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                  Envie o link privado para o cliente ver débitos e pagar via Pix.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPortalCliente(null)}
                aria-label="Fechar janela do portal"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border bg-white"
                style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4">
              <ClientPortalShareCard
                clienteId={portalCliente.id}
                clienteNome={portalCliente.nome}
                clienteTelefone={portalCliente.telefone}
                ledgerId={ledgerId}
                storageMode={storageMode}
                pixEnabled={pixEnabled}
                defaultRequireLast4={defaultRequireLast4}
                canManagePortal={canManagePortal}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
