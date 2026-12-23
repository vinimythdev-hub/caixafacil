import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSignature,
  Paperclip,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatCpfBR, isValidCpfDigits } from '../../shared/cpf.mjs';
import type { StorageMode } from '../domain/api';
import { getValorOriginalDivida, isDividaFixa } from '../domain/finance';
import { formatBRL, formatDateBR, formatPhoneBR, padDia } from '../domain/format';
import type { CaixaFacilData, Cliente, Emprestimo } from '../domain/types';
import { LoanTermModal } from './LoanTermModal';
import { LoanDocumentsSection } from './drawer/LoanDocumentsSection';

type FiltroTermos = 'todos' | 'sem_cpf' | 'sem_termo' | 'emitido' | 'quitados';

interface TermosDocsViewProps {
  data: CaixaFacilData;
  ledgerId: string | null;
  ledgerName?: string;
  storageMode: StorageMode;
  ocultarValores: boolean;
  canUploadDocuments: boolean;
  canDeleteDocuments: boolean;
  onSaveTermInfo: (payload: {
    emprestimoId: string;
    clienteId: string;
    clienteCpf?: string;
    termoCodigo: string;
    termoEmitidoEm: string;
    termoHashSha256: string;
  }) => void;
  onAbrirEmprestimo: (emprestimoId: string) => void;
}

export function TermosDocsView({
  data,
  ledgerId,
  ledgerName,
  storageMode,
  ocultarValores,
  canUploadDocuments,
  canDeleteDocuments,
  onSaveTermInfo,
  onAbrirEmprestimo,
}: TermosDocsViewProps) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroTermos>('todos');
  const [expandedDocsId, setExpandedDocsId] = useState<string | null>(null);
  const [termTarget, setTermTarget] = useState<{ emprestimo: Emprestimo; cliente: Cliente } | null>(null);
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

  const clienteMap = useMemo(() => new Map(data.clientes.map((c) => [c.id, c])), [data.clientes]);

  const contratosEnriquecidos = useMemo(() => {
    return data.emprestimos
      .map((emp) => {
        const cli = clienteMap.get(emp.clienteId);
        if (!cli) return null;
        const temCpfValido = isValidCpfDigits(cli.cpf ?? '');
        const temTermo = Boolean(emp.termoCodigo);
        return { emp, cli, temCpfValido, temTermo };
      })
      .filter((x): x is { emp: Emprestimo; cli: Cliente; temCpfValido: boolean; temTermo: boolean } => x !== null)
      .sort((a, b) => {
        if (a.emp.status !== b.emp.status) return a.emp.status === 'ativo' ? -1 : 1;
        return b.emp.dataInicio.localeCompare(a.emp.dataInicio);
      });
  }, [data.emprestimos, clienteMap]);

  const stats = useMemo(() => {
    let ativos = 0;
    let comTermo = 0;
    let semCpfAtivo = 0;
    let semTermoAtivo = 0;
    let quitados = 0;
    for (const item of contratosEnriquecidos) {
      if (item.emp.status === 'quitado') {
        quitados += 1;
      } else {
        ativos += 1;
        if (!item.temCpfValido) semCpfAtivo += 1;
        if (!item.temTermo) semTermoAtivo += 1;
      }
      if (item.temTermo) comTermo += 1;
    }
    return {
      todos: contratosEnriquecidos.length,
      ativos,
      comTermo,
      semCpfAtivo,
      semTermoAtivo,
      quitados,
    };
  }, [contratosEnriquecidos]);

  const termo = busca.trim().toLowerCase();
  const termoDigitos = busca.replace(/\D/g, '');
  const filtrados = useMemo(() => {
    return contratosEnriquecidos.filter(({ emp, cli, temCpfValido, temTermo }) => {
      if (filtro === 'sem_cpf' && (temCpfValido || emp.status !== 'ativo')) return false;
      if (filtro === 'sem_termo' && (temTermo || emp.status !== 'ativo')) return false;
      if (filtro === 'emitido' && !temTermo) return false;
      if (filtro === 'quitados' && emp.status !== 'quitado') return false;
      if (!termo) return true;
      return (
        cli.nome.toLowerCase().includes(termo) ||
        (cli.referencia ?? '').toLowerCase().includes(termo) ||
        (emp.termoCodigo ?? '').toLowerCase().includes(termo) ||
        (termoDigitos.length >= 2 && ((cli.cpf ?? '').includes(termoDigitos) || cli.telefone.includes(termoDigitos)))
      );
    });
  }, [contratosEnriquecidos, filtro, termo, termoDigitos]);

  return (
    <div className="space-y-5">
      {/* KPIs Jurídicos acionáveis */}
      <section aria-label="Resumo jurídico dos contratos" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setFiltro('todos')}
          className="ui-transition rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] md:p-4"
          style={{ borderColor: filtro === 'todos' ? 'var(--p-action)' : 'var(--p-border)' }}
        >
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Contratos ativos
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
            {stats.ativos}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] md:text-xs" style={{ color: 'var(--p-muted)' }}>
            {stats.todos} no total ({stats.quitados} quitados)
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFiltro('emitido')}
          className="ui-transition rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] md:p-4"
          style={{ borderColor: filtro === 'emitido' ? 'var(--p-action)' : 'var(--p-border)' }}
        >
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Termos emitidos
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:text-2xl" style={{ color: 'var(--p-success-ink)' }}>
            {stats.comTermo}
          </p>
          <p className="mt-0.5 text-[11px] md:text-xs" style={{ color: 'var(--p-muted)' }}>
            Com código e SHA-256
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFiltro('sem_cpf')}
          className="ui-transition rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] md:p-4"
          style={{ borderColor: filtro === 'sem_cpf' ? 'var(--p-action)' : 'var(--p-border)' }}
        >
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Sem CPF (ativos)
          </span>
          <p
            className="tabular-nums mt-1 text-lg font-bold md:text-2xl"
            style={{ color: stats.semCpfAtivo > 0 ? 'var(--p-warn-ink)' : 'var(--p-ink-strong)' }}
          >
            {stats.semCpfAtivo}
          </p>
          <p className="mt-0.5 text-[11px] md:text-xs" style={{ color: 'var(--p-muted)' }}>
            {stats.semCpfAtivo > 0 ? 'Clique para regularizar' : 'Todos com CPF válido'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFiltro('sem_termo')}
          className="ui-transition rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] md:p-4"
          style={{ borderColor: filtro === 'sem_termo' ? 'var(--p-action)' : 'var(--p-border)' }}
        >
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Sem termo emitido
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
            {stats.semTermoAtivo}
          </p>
          <p className="mt-0.5 text-[11px] md:text-xs" style={{ color: 'var(--p-muted)' }}>
            Aguardando impressão A4
          </p>
        </button>
      </section>

      {/* Cabeçalho, busca e chips */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              Termos de Empréstimo e Documentos
            </h2>
            <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
              Emita contratos com CPF válido (CPC art. 784, III) e guarde termos assinados, RG/CNH e comprovantes.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--p-muted)' }}
            />
            <input
              ref={searchInputRef}
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar nome, CPF ou código..."
              aria-label="Buscar em Termos e Documentos"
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
        </div>

        <div
          className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0"
          role="group"
          aria-label="Filtrar termos e documentos"
        >
          {(
            [
              { id: 'todos', label: 'Todos', count: stats.todos },
              { id: 'sem_cpf', label: 'Sem CPF', count: stats.semCpfAtivo },
              { id: 'sem_termo', label: 'Sem Termo', count: stats.semTermoAtivo },
              { id: 'emitido', label: 'Com Termo', count: stats.comTermo },
              { id: 'quitados', label: 'Quitados', count: stats.quitados },
            ] as { id: FiltroTermos; label: string; count: number }[]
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
      </div>

      {/* Lista de Contratos */}
      {filtrados.length === 0 ? (
        <div
          className="rounded-xl border bg-white p-8 text-center"
          style={{ borderColor: 'var(--p-border)' }}
        >
          <p className="text-base font-medium" style={{ color: 'var(--p-ink-strong)' }}>
            {contratosEnriquecidos.length === 0
              ? 'Nenhum contrato cadastrado ainda.'
              : 'Nenhum contrato encontrado para esse filtro.'}
          </p>
          {contratosEnriquecidos.length > 0 && (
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
        <div className="space-y-3">
          {filtrados.map(({ emp, cli, temCpfValido, temTermo }) => {
            const fixa = isDividaFixa(emp);
            const principal = fixa ? getValorOriginalDivida(emp) : emp.valorEmprestado;
            const docsOpen = expandedDocsId === emp.id;

            return (
              <article
                key={emp.id}
                className="rounded-xl border bg-white p-4"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                        {cli.nome}
                      </h3>
                      {cli.referencia && (
                        <span className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                          ({cli.referencia})
                        </span>
                      )}
                      {temCpfValido ? (
                        <span
                          className="tabular-nums inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: 'var(--p-bg)',
                            borderColor: 'var(--p-border)',
                            color: 'var(--p-ink-strong)',
                          }}
                        >
                          <ShieldCheck className="h-3 w-3" style={{ color: 'var(--p-action)' }} />
                          CPF: {formatCpfBR(cli.cpf)}
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: 'var(--p-warn-bg)',
                            borderColor: 'var(--p-warn-border)',
                            color: 'var(--p-warn-ink)',
                          }}
                        >
                          <AlertCircle className="h-3 w-3" />
                          CPF pendente
                        </span>
                      )}
                      {temTermo && (
                        <span
                          className="tabular-nums inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: 'var(--p-success-bg)',
                            borderColor: 'var(--p-success-border)',
                            color: 'var(--p-success-ink)',
                          }}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {emp.termoCodigo}
                        </span>
                      )}
                    </div>

                    <div className="tabular-nums flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--p-muted)' }}>
                      <span>
                        Principal: <strong style={{ color: 'var(--p-ink-strong)' }}>{formatBRL(principal, ocultarValores)}</strong>
                      </span>
                      <span>
                        {fixa
                          ? emp.dataVencimentoCombinada
                            ? `Sem juros • Prazo ${formatDateBR(emp.dataVencimentoCombinada)}`
                            : 'Sem juros (Quitação direta)'
                          : `Juro mensal • Todo dia ${padDia(emp.diaVencimento)}`}
                      </span>
                      <span>Início: {formatDateBR(emp.dataInicio)}</span>
                      {cli.telefone && <span>Tel.: {formatPhoneBR(cli.telefone)}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTermTarget({ emprestimo: emp, cliente: cli })}
                      className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold active:scale-[0.98]"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      <FileSignature className="h-4 w-4" />
                      <span>{temTermo ? 'Imprimir Termo' : 'Gerar Termo'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setExpandedDocsId((prev) => (prev === emp.id ? null : emp.id))}
                      aria-expanded={docsOpen}
                      className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{
                        borderColor: docsOpen ? 'var(--p-action)' : 'var(--p-border-strong)',
                        backgroundColor: docsOpen ? 'var(--p-surface)' : '#ffffff',
                        color: 'var(--p-ink-strong)',
                      }}
                    >
                      <Paperclip className="h-3.5 w-3.5" style={{ color: 'var(--p-action)' }} />
                      <span>Anexos</span>
                      {docsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => onAbrirEmprestimo(emp.id)}
                      className="ui-transition inline-flex min-h-10 items-center rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                    >
                      Detalhes
                    </button>
                  </div>
                </div>

                {docsOpen && (
                  <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--p-border)' }}>
                    <LoanDocumentsSection
                      ledgerId={ledgerId}
                      emprestimoId={emp.id}
                      clienteId={cli.id}
                      storageMode={storageMode}
                      canUpload={canUploadDocuments}
                      canDelete={canDeleteDocuments}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {termTarget && (
        <LoanTermModal
          open={Boolean(termTarget)}
          emprestimo={
            data.emprestimos.find((e) => e.id === termTarget.emprestimo.id) ?? termTarget.emprestimo
          }
          cliente={
            data.clientes.find((c) => c.id === termTarget.cliente.id) ?? termTarget.cliente
          }
          credorConfig={data.credorConfig}
          pixConfig={data.pixConfig}
          ledgerName={ledgerName}
          onClose={() => setTermTarget(null)}
          onSaveTermInfo={onSaveTermInfo}
        />
      )}
    </div>
  );
}
