import { useState } from 'react';
import { MessageCircle, Phone, Plus, QrCode, Search, Copy, X } from 'lucide-react';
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
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [portalCliente, setPortalCliente] = useState<Cliente | null>(null);

  const termo = busca.trim().toLowerCase();
  const filtrados = clientes
    .filter((c) => {
      if (!termo) return true;
      return (
        c.nome.toLowerCase().includes(termo) ||
        (c.referencia ?? '').toLowerCase().includes(termo) ||
        c.telefone.includes(termo.replace(/\D/g, ''))
      );
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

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

        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--p-muted)' }}
          />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar nome, apelido ou telefone..."
            aria-label="Buscar cliente"
            className="min-h-11 w-full rounded-lg border bg-white py-2 pr-3 pl-9 text-base sm:text-sm"
            style={{ borderColor: 'var(--p-border-strong)' }}
          />
        </div>
      </div>

      {filtrados.length === 0 ? (
        <div
          className="rounded-xl border p-8 text-center"
          style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border)' }}
        >
          <p className="text-base font-medium" style={{ color: 'var(--p-ink-strong)' }}>
            {clientes.length === 0 ? 'Nenhum cliente cadastrado ainda.' : 'Nenhum cliente encontrado para essa busca.'}
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--p-muted)' }}>
            Ao cadastrar um novo empréstimo, o cliente aparece aqui automaticamente.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtrados.map((cli) => {
            const doCliente = emprestimos.filter((e) => e.clienteId === cli.id);
            const ativos = doCliente.filter((e) => e.status === 'ativo');
            const quitados = doCliente.filter((e) => e.status === 'quitado');
            const totalAtivo = ativos.reduce((acc, cur) => acc + cur.valorEmprestado, 0);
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
            const pont = avaliarPontualidadeCliente(cli.id, emprestimos);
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
