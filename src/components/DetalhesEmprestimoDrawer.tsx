import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  FileSignature,
  Link2,
  MessageCircle,
  ReceiptText,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { formatCpfBR, isValidCpfDigits, stripCpfDigits } from '../../shared/cpf.mjs';
import type { LedgerItem, StorageMode } from '../domain/api';
import type { ReceiptData } from '../domain/receipt';
import { useDrawerClose } from '../hooks/useDrawerClose';
import { ClientPortalShareCard } from './ClientPortalShareCard';
import { LoanTermModal } from './LoanTermModal';
import { CapitalMovementsSection } from './drawer/CapitalMovementsSection';
import { LoanDocumentsSection } from './drawer/LoanDocumentsSection';
import { PaymentHistorySection } from './drawer/PaymentHistorySection';
import { TransferContractSection } from './drawer/TransferContractSection';
import {
  avaliarPontualidadeCliente,
  calcularEncargosAtraso,
  getTodayISO,
  getTotalPagoDividaFixa,
  getValorOriginalDivida,
  interpolarMensagemDividaFixa,
  interpolarMensagemWhatsApp,
  isDividaFixa,
  verificarComprovanteDuplicado,
} from '../domain/finance';
import {
  buildWhatsAppUrl,
  formatBRL,
  formatBRLPlain,
  formatCompetenciaLabel,
  formatDateBR,
  formatPercent,
  formatPhoneBR,
  padDia,
  parseBRLToCents,
  stripDigits,
} from '../domain/format';
import type {
  Cliente,
  CredorConfig,
  Emprestimo,
  FormaPagamento,
  ModalidadeContrato,
  PagamentoJuro,
  PixConfig,
  StatusCobrancaMes,
} from '../domain/types';
import { StatusBadge } from './StatusBadge';

interface DetalhesEmprestimoDrawerProps {
  open: boolean;
  emprestimo?: Emprestimo;
  cliente?: Cliente;
  competencia: string;
  statusMes?: StatusCobrancaMes;
  diasAtraso?: number;
  pagamentoMes?: PagamentoJuro;
  templateLembrete: string;
  templateRecibo: string;
  ocultarValores: boolean;
  canReceiveInterest?: boolean;
  canReverseInterest?: boolean;
  canEditCapital?: boolean;
  canDeleteRecords?: boolean;
  canCreateLoan?: boolean;
  isAdmin?: boolean;
  todosEmprestimos?: Emprestimo[];
  todosClientes?: Cliente[];
  currentLedgerId?: string | null;
  ledgerName?: string;
  availableLedgers?: LedgerItem[];
  storageMode?: StorageMode;
  pixEnabled?: boolean;
  defaultRequireLast4?: boolean;
  canManagePortal?: boolean;
  credorConfig?: CredorConfig;
  pixConfig?: PixConfig;
  onClose: () => void;
  onOpenContrato?: (emprestimoId: string) => void;
  onOpenReceipt?: (receipt: ReceiptData) => void;
  onSaveTermInfo?: (payload: {
    emprestimoId: string;
    clienteId: string;
    clienteCpf?: string;
    termoCodigo: string;
    termoEmitidoEm: string;
    termoHashSha256: string;
  }) => void;
  onAtualizarCadastro: (payload: {
    clienteId: string;
    emprestimoId: string;
    nome: string;
    cpf?: string;
    endereco?: string;
    referencia: string;
    telefone: string;
    diaVencimento: number;
    juroMensalCents: number;
    dataVencimentoCombinada?: string;
    multaAtrasoCents?: number;
    juroDiarioAtrasoPercent?: number;
    observacoes: string;
  }) => void;
  onRenegociarContrato?: (payload: {
    emprestimoId: string;
    novaModalidade: ModalidadeContrato;
    novoValorPrincipalCents: number;
    diaVencimento: number;
    novoJuroMensalCents: number;
    dataRenegociacao: string;
    dataVencimentoCombinada?: string;
    observacao: string;
  }) => void;
  onReceberJuro: (
    emprestimoId: string,
    competencia: string,
    forma: FormaPagamento,
    valorPagoCents: number,
    dataPagamento: string,
    codigoComprovante?: string,
  ) => void;
  onEstornarJuro: (emprestimoId: string, competencia: string) => void;
  onReceberDividaFixa?: (
    emprestimoId: string,
    valorPagoCents: number,
    forma: FormaPagamento,
    dataPagamento: string,
    obs: string,
    codigoComprovante?: string,
  ) => void;
  onEstornarMovimentoDividaFixa?: (emprestimoId: string, movimentoId: string) => void;
  onAporteCapital: (emprestimoId: string, valorAporteCents: number, novoJuroCents: number | undefined, data: string, obs: string) => void;
  onAbaterCapital: (emprestimoId: string, valorAbatidoCents: number, novoJuroCents: number | undefined, data: string, obs: string) => void;
  onQuitarEmprestimo: (emprestimoId: string, data: string, obs: string) => void;
  onExcluirEmprestimo: (emprestimoId: string) => void;
  onTransferContract?: (emprestimoId: string, targetLedgerId: string) => Promise<void> | void;
}

export function DetalhesEmprestimoDrawer({
  open,
  emprestimo,
  cliente,
  competencia,
  statusMes = 'a_vencer',
  diasAtraso = 0,
  pagamentoMes,
  templateLembrete,
  templateRecibo,
  ocultarValores,
  canReceiveInterest = true,
  canReverseInterest = true,
  canEditCapital = true,
  canDeleteRecords = true,
  canCreateLoan = true,
  isAdmin = false,
  todosEmprestimos = [],
  todosClientes = [],
  currentLedgerId = null,
  ledgerName,
  availableLedgers = [],
  storageMode = 'browser-local',
  pixEnabled = false,
  defaultRequireLast4 = true,
  canManagePortal = true,
  credorConfig,
  pixConfig,
  onClose,
  onOpenContrato,
  onOpenReceipt,
  onSaveTermInfo,
  onAtualizarCadastro,
  onRenegociarContrato,
  onReceberJuro,
  onEstornarJuro,
  onReceberDividaFixa,
  onEstornarMovimentoDividaFixa,
  onAporteCapital,
  onAbaterCapital,
  onQuitarEmprestimo,
  onExcluirEmprestimo,
  onTransferContract,
}: DetalhesEmprestimoDrawerProps) {
  const [nome, setNome] = useState('');
  const [cpfInput, setCpfInput] = useState('');
  const [enderecoInput, setEnderecoInput] = useState('');
  const [cpfEditErro, setCpfEditErro] = useState('');
  const [referencia, setReferencia] = useState('');
  const [telefone, setTelefone] = useState('');
  const [termModalOpen, setTermModalOpen] = useState(false);
  const [diaVencimento, setDiaVencimento] = useState('1');
  const [dataVencimentoCombinada, setDataVencimentoCombinada] = useState('');
  const [juroInput, setJuroInput] = useState('');
  const [valorPagoDividaInput, setValorPagoDividaInput] = useState('');
  const [erroDividaPgto, setErroDividaPgto] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [salvoMsg, setSalvoMsg] = useState('');
  const [copiadoMsg, setCopiadoMsg] = useState(false);

  const [formaPgto, setFormaPgto] = useState<FormaPagamento>('Pix');
  const [dataPgto, setDataPgto] = useState(getTodayISO());
  const [codigoComprovanteInput, setCodigoComprovanteInput] = useState('');

  const [confirmExcluir, setConfirmExcluir] = useState(false);
  const [multaAtrasoInput, setMultaAtrasoInput] = useState('');
  const [juroDiaAtrasoInput, setJuroDiaAtrasoInput] = useState('');
  const [usarEncargosAtraso, setUsarEncargosAtraso] = useState(false);
  const [activeTab, setActiveTab] = useState<'cobrar' | 'capital' | 'historico'>('cobrar');

  const handleBackdropClick = useDrawerClose(open, onClose);
  const destinationLedgers = availableLedgers.filter((l) => !l.archived && l.id !== currentLedgerId);

  useEffect(() => {
    if (!open) return;
    setActiveTab('cobrar');
  }, [open, emprestimo?.id]);

  useEffect(() => {
    if (!open || !emprestimo || !cliente) return;
    setNome(cliente.nome);
    setCpfInput(formatCpfBR(cliente.cpf ?? ''));
    setEnderecoInput(cliente.endereco ?? '');
    setCpfEditErro('');
    setReferencia(cliente.referencia ?? '');
    setTelefone(formatPhoneBR(cliente.telefone));
    setDiaVencimento(String(emprestimo.diaVencimento));
    setDataVencimentoCombinada(emprestimo.dataVencimentoCombinada ?? '');
    setJuroInput(formatBRLPlain(emprestimo.juroMensalValor));
    setValorPagoDividaInput(formatBRLPlain(emprestimo.valorEmprestado));
    setErroDividaPgto('');
    setObservacoes(emprestimo.observacoes ?? '');
    setSalvoMsg('');
    setCopiadoMsg(false);
    setConfirmExcluir(false);
    setDataPgto(getTodayISO());
    setCodigoComprovanteInput('');
    setMultaAtrasoInput(emprestimo.multaAtrasoCents ? formatBRLPlain(emprestimo.multaAtrasoCents) : '');
    setJuroDiaAtrasoInput(emprestimo.juroDiarioAtrasoPercent ? String(emprestimo.juroDiarioAtrasoPercent).replace('.', ',') : '');
    setUsarEncargosAtraso(false);
  }, [open, emprestimo, cliente]);

  if (!open || !emprestimo || !cliente) return null;

  const comprovanteDuplicado = codigoComprovanteInput.trim()
    ? verificarComprovanteDuplicado(
        {
          clientes: todosClientes.length > 0 ? todosClientes : [cliente],
          emprestimos: todosEmprestimos.length > 0 ? todosEmprestimos : [emprestimo],
        },
        codigoComprovanteInput,
      )
    : null;

  const renderCodigoComprovanteField = (inputId: string, labelText: string) => (
    <div>
      <label htmlFor={inputId} className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
        {labelText}
      </label>
      <input
        id={inputId}
        type="text"
        value={codigoComprovanteInput}
        onChange={(e) => setCodigoComprovanteInput(e.target.value)}
        placeholder="Ex: E123456782026..."
        className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
        style={{ borderColor: comprovanteDuplicado ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
      />
      {comprovanteDuplicado && (
        <div
          className="mt-1.5 rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            backgroundColor: 'var(--p-danger-bg)',
            borderColor: 'var(--p-danger-border)',
            color: 'var(--p-danger-ink)',
          }}
        >
          Atenção: este código ({comprovanteDuplicado.codigoNormalizado}) já foi usado em{' '}
          {formatDateBR(comprovanteDuplicado.data)} para {comprovanteDuplicado.clienteNome} (
          {formatBRL(comprovanteDuplicado.valorCents)}).
        </div>
      )}
    </div>
  );

  const fixa = isDividaFixa(emprestimo);
  const valorOriginalDivida = getValorOriginalDivida(emprestimo);
  const totalPagoDivida = getTotalPagoDividaFixa(emprestimo);
  const valorPagoDividaCents = parseBRLToCents(valorPagoDividaInput);
  const ultimoMovimentoDivida =
    fixa && emprestimo.movimentosCapital.length > 0
      ? emprestimo.movimentosCapital[emprestimo.movimentosCapital.length - 1]
      : undefined;
  const podeEstornarUltimoMov = Boolean(
    fixa &&
      ultimoMovimentoDivida &&
      (ultimoMovimentoDivida.tipo === 'abatimento' || ultimoMovimentoDivida.tipo === 'quitacao') &&
      (canReverseInterest || canEditCapital) &&
      onEstornarMovimentoDividaFixa,
  );

  const compLabel = formatCompetenciaLabel(competencia);
  const juroFormatado = formatBRL(emprestimo.juroMensalValor, false);
  const mensagemWhatsApp = fixa
    ? interpolarMensagemDividaFixa({
        nome: cliente.nome,
        restanteFormatado: formatBRL(emprestimo.valorEmprestado, false),
        valorPagoFormatado:
          emprestimo.status === 'quitado'
            ? formatBRL(valorOriginalDivida, false)
            : ultimoMovimentoDivida?.tipo === 'abatimento'
              ? formatBRL(ultimoMovimentoDivida.valorMovimento, false)
              : undefined,
        dataCombinadaFormatada: emprestimo.dataVencimentoCombinada
          ? formatDateBR(emprestimo.dataVencimentoCombinada)
          : undefined,
        quitada: emprestimo.status === 'quitado',
      })
    : interpolarMensagemWhatsApp(pagamentoMes ? templateRecibo : templateLembrete, {
        nome: cliente.nome,
        dia: emprestimo.diaVencimento,
        juroFormatado,
        competenciaLabel: compLabel,
      });
  const whatsappUrl = buildWhatsAppUrl(telefone || cliente.telefone, mensagemWhatsApp);

  const extractFormaFromObs = (obs?: string): FormaPagamento => {
    if (!obs) return 'Pix';
    if (obs.includes('Dinheiro')) return 'Dinheiro';
    if (obs.includes('Transferência')) return 'Transferência';
    if (obs.includes('Outro')) return 'Outro';
    return 'Pix';
  };

  const buildMovReceipt = (mov: Emprestimo['movimentosCapital'][number]): ReceiptData | null => {
    if (mov.tipo !== 'abatimento' && mov.tipo !== 'quitacao') return null;
    if (fixa) {
      return {
        id: mov.id,
        tipo: mov.tipo === 'quitacao' || mov.capitalDepois === 0 ? 'divida_quitada' : 'divida_parcial',
        ledgerName,
        emprestimoId: emprestimo.id,
        movimentoId: mov.id,
        clienteNome: cliente.nome,
        clienteTelefone: cliente.telefone,
        valorPagoCents: mov.valorMovimento,
        saldoRestanteCents: mov.capitalDepois,
        dataPagamentoISO: mov.data,
        formaPagamento: extractFormaFromObs(mov.observacao),
      };
    }
    if (mov.tipo === 'quitacao') {
      return {
        id: mov.id,
        tipo: 'emprestimo_quitado',
        ledgerName,
        emprestimoId: emprestimo.id,
        movimentoId: mov.id,
        clienteNome: cliente.nome,
        clienteTelefone: cliente.telefone,
        valorPagoCents: mov.valorMovimento,
        saldoRestanteCents: 0,
        dataPagamentoISO: mov.data,
        formaPagamento: extractFormaFromObs(mov.observacao),
      };
    }
    return null;
  };

  const handleCopyPhone = async () => {
    const formatted = formatPhoneBR(telefone || cliente.telefone);
    if (!formatted) return;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiadoMsg(true);
      setTimeout(() => setCopiadoMsg(false), 2000);
    } catch {
      // ignora em ambiente sem permissão
    }
  };

  const handleSalvarCadastro = (e: React.FormEvent) => {
    e.preventDefault();
    const juroCents = fixa ? 0 : parseBRLToCents(juroInput);
    const diaFromCombinada =
      fixa && /^\d{4}-\d{2}-\d{2}$/.test(dataVencimentoCombinada)
        ? Number.parseInt(dataVencimentoCombinada.slice(8, 10), 10)
        : Number.parseInt(diaVencimento, 10);
    const diaNum = Number.isFinite(diaFromCombinada) ? diaFromCombinada : emprestimo.diaVencimento;
    if (!nome.trim() || juroCents < 0 || !Number.isFinite(diaNum)) return;

    const cleanCpf = stripCpfDigits(cpfInput);
    if (cleanCpf && !isValidCpfDigits(cleanCpf)) {
      setCpfEditErro('CPF inválido (11 dígitos).');
      return;
    }
    setCpfEditErro('');

    const multaCents = parseBRLToCents(multaAtrasoInput);
    const juroDiaNum = Number.parseFloat(juroDiaAtrasoInput.replace(',', '.'));

    onAtualizarCadastro({
      clienteId: cliente.id,
      emprestimoId: emprestimo.id,
      nome: nome.trim(),
      cpf: cleanCpf || undefined,
      endereco: enderecoInput.trim() || undefined,
      referencia: referencia.trim(),
      telefone: stripDigits(telefone),
      diaVencimento: Math.min(31, Math.max(1, diaNum)),
      juroMensalCents: juroCents,
      dataVencimentoCombinada: fixa && dataVencimentoCombinada ? dataVencimentoCombinada : undefined,
      multaAtrasoCents: multaCents > 0 ? multaCents : undefined,
      juroDiarioAtrasoPercent: Number.isFinite(juroDiaNum) && juroDiaNum > 0 ? Math.min(100, Number(juroDiaNum.toFixed(3))) : undefined,
      observacoes: observacoes.trim(),
    });
    setSalvoMsg('Dados salvos.');
    setTimeout(() => setSalvoMsg(''), 2500);
  };

  const encargosAtraso = calcularEncargosAtraso(emprestimo, competencia);
  const pontualidade = avaliarPontualidadeCliente(
    cliente.id,
    todosEmprestimos.length > 0 ? todosEmprestimos : [emprestimo],
  );
  const valorReceberComOuSemEncargos =
    usarEncargosAtraso && encargosAtraso.totalEncargosCents > 0
      ? encargosAtraso.totalSugeridoCents
      : emprestimo.juroMensalValor;

  const historicoCount = emprestimo.movimentosCapital.length + emprestimo.pagamentosJuros.length;

  return (
    <>
      <div
        data-drawer-backdrop="true"
        className="fixed inset-0 z-50 flex justify-end bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-detalhes-emprestimo"
      onClick={handleBackdropClick}
    >
      <div
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-xl flex-col overflow-hidden border-l shadow-xl"
        style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border-strong)' }}
      >
        {/* Cabeçalho */}
        <div
          className="flex items-start justify-between gap-3 border-b px-5 py-4"
          style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="titulo-detalhes-emprestimo" className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                {cliente.nome}
              </h2>
              <StatusBadge status={statusMes} diasAtraso={diasAtraso} />
              {fixa && (
                <span
                  className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                  style={{ backgroundColor: '#ffffff', borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                >
                  Sem juros
                </span>
              )}
            </div>
            {fixa ? (
              <p className="tabular-nums mt-0.5 text-sm" style={{ color: 'var(--p-muted)' }}>
                {emprestimo.dataVencimentoCombinada
                  ? `Prazo combinado: ${formatDateBR(emprestimo.dataVencimentoCombinada)}`
                  : 'Sem data marcada'}{' '}
                • Falta pagar:{' '}
                <strong style={{ color: 'var(--p-ink-strong)' }}>{formatBRL(emprestimo.valorEmprestado, ocultarValores)}</strong> • Inicial:{' '}
                <strong style={{ color: 'var(--p-ink-strong)' }}>{formatBRL(valorOriginalDivida, ocultarValores)}</strong>
              </p>
            ) : (
              <p className="tabular-nums mt-0.5 text-sm" style={{ color: 'var(--p-muted)' }}>
                Vencimento todo dia {padDia(emprestimo.diaVencimento)} • Emprestado:{' '}
                <strong style={{ color: 'var(--p-ink-strong)' }}>{formatBRL(emprestimo.valorEmprestado, ocultarValores)}</strong> • Juro:{' '}
                <strong style={{ color: 'var(--p-ink-strong)' }}>
                  {formatBRL(emprestimo.juroMensalValor, ocultarValores)} ({formatPercent(emprestimo.taxaMensalPercent)})
                </strong>
              </p>
            )}
            {pontualidade.nivel !== 'novo' && (
              <p className="tabular-nums mt-1 text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                Histórico de pontualidade: <strong style={{ color: 'var(--p-ink-strong)' }}>{pontualidade.detalhe}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes do empréstimo"
            className="ui-transition inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border hover:bg-white"
            style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Barra de 3 micro-abas internas */}
        <div
          role="tablist"
          aria-label="Seções do contrato"
          className="grid grid-cols-3 gap-1.5 border-b px-4 py-2"
          style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
        >
          {(
            [
              { id: 'cobrar', label: fixa ? 'Pagar / Quitar' : 'Cobrar / Pagar' },
              { id: 'capital', label: 'Capital & Dados' },
              { id: 'historico', label: 'Histórico & Portal', count: historicoCount },
            ] as { id: 'cobrar' | 'capital' | 'historico'; label: string; count?: number }[]
          ).map((t) => {
            const ativo = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => setActiveTab(t.id)}
                className="ui-transition tabular-nums inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold"
                style={{
                  borderColor: ativo ? 'var(--p-action)' : 'var(--p-border)',
                  backgroundColor: ativo ? 'var(--p-action)' : '#ffffff',
                  color: ativo ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                }}
              >
                <span className="truncate">{t.label}</span>
                {typeof t.count === 'number' && (
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px]"
                    style={{
                      backgroundColor: ativo ? 'rgba(255,255,255,0.2)' : 'var(--p-surface)',
                      color: ativo ? 'var(--p-action-ink)' : 'var(--p-muted)',
                    }}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {activeTab === 'cobrar' && (
            <>
              {(emprestimo.contratoOrigemId || emprestimo.contratoDestinoId) && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
              style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
            >
              <span className="flex items-center gap-1.5 font-medium">
                <Link2 className="h-3.5 w-3.5" style={{ color: 'var(--p-action)' }} />
                {emprestimo.contratoDestinoId
                  ? 'Este contrato foi encerrado por renegociação e substituído por um novo acordo.'
                  : 'Este acordo foi originado da renegociação de um contrato anterior.'}
              </span>
              {onOpenContrato && (emprestimo.contratoDestinoId || emprestimo.contratoOrigemId) && (
                <button
                  type="button"
                  onClick={() => onOpenContrato(emprestimo.contratoDestinoId ?? emprestimo.contratoOrigemId!)}
                  className="min-h-8 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#ebf0ee]"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-action)' }}
                >
                  {emprestimo.contratoDestinoId ? 'Abrir Novo Acordo' : 'Ver Contrato Anterior'}
                </button>
              )}
            </div>
          )}

          {/* Bloco de cobrança / recebimento */}
          {fixa ? (
            <section
              aria-label="Pagamento e quitação da dívida"
              className="space-y-4 rounded-xl border p-4"
              style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    Quitação da Dívida (Sem Juros)
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                    Pague tudo de uma vez para quitar ou registre um pagamento parcial.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                    >
                      <MessageCircle className="h-4 w-4" />
                      {emprestimo.status === 'quitado' ? 'Enviar Recibo' : 'Cobrar no WhatsApp'}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                    style={{ borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiadoMsg ? 'Copiado!' : 'Copiar nº'}
                  </button>
                </div>
              </div>

              <div
                className="tabular-nums grid grid-cols-3 gap-2 rounded-lg border bg-white p-3"
                style={{ borderColor: 'var(--p-border)' }}
              >
                <div>
                  <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                    Dívida inicial
                  </span>
                  <strong className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
                    {formatBRL(valorOriginalDivida, ocultarValores)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                    Já pago
                  </span>
                  <strong className="text-sm" style={{ color: 'var(--p-success-ink)' }}>
                    {formatBRL(totalPagoDivida, ocultarValores)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                    Falta quitar
                  </span>
                  <strong className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
                    {formatBRL(emprestimo.valorEmprestado, ocultarValores)}
                  </strong>
                </div>
              </div>

              {emprestimo.status === 'quitado' ? (
                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-3"
                  style={{ borderColor: 'var(--p-success-border)' }}
                >
                  <div className="text-sm">
                    <p className="font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                      Dívida quitada em {emprestimo.dataQuitacao ? formatDateBR(emprestimo.dataQuitacao) : 'data registrada'}
                    </p>
                    <p className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
                      Total recebido: {formatBRL(totalPagoDivida || valorOriginalDivida, ocultarValores)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenReceipt && ultimoMovimentoDivida && (
                      <button
                        type="button"
                        onClick={() => {
                          const r = buildMovReceipt(ultimoMovimentoDivida);
                          if (r) onOpenReceipt(r);
                        }}
                        className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                        style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                      >
                        <ReceiptText className="h-3.5 w-3.5" />
                        Comprovante
                      </button>
                    )}
                    {podeEstornarUltimoMov && ultimoMovimentoDivida && (
                      <button
                        type="button"
                        onClick={() => onEstornarMovimentoDividaFixa?.(emprestimo.id, ultimoMovimentoDivida.id)}
                        className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-[#fee2e2]"
                        style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-danger-ink)' }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Desfazer Quitação
                      </button>
                    )}
                  </div>
                </div>
              ) : (canReceiveInterest || canEditCapital) && onReceberDividaFixa ? (
                <div className="space-y-3 rounded-lg border bg-white p-3.5" style={{ borderColor: 'var(--p-border-strong)' }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="divida-valor-pago" className="text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                      Quanto o cliente está pagando agora (R$)
                    </label>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setValorPagoDividaInput(formatBRLPlain(emprestimo.valorEmprestado));
                          setErroDividaPgto('');
                        }}
                        className="rounded-md border px-2.5 py-1 text-[11px] font-semibold hover:bg-[#ebf0ee]"
                        style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                      >
                        Total ({formatBRL(emprestimo.valorEmprestado)})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setValorPagoDividaInput('');
                          setErroDividaPgto('');
                        }}
                        className="rounded-md border px-2.5 py-1 text-[11px] font-semibold hover:bg-[#ebf0ee]"
                        style={{ borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}
                      >
                        Outro valor
                      </button>
                    </div>
                  </div>

                  <input
                    id="divida-valor-pago"
                    type="text"
                    inputMode="decimal"
                    value={valorPagoDividaInput}
                    onChange={(e) => {
                      setValorPagoDividaInput(e.target.value);
                      setErroDividaPgto('');
                    }}
                    placeholder={`Ex: ${formatBRLPlain(emprestimo.valorEmprestado)}`}
                    className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base font-bold"
                    style={{ borderColor: erroDividaPgto ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
                  />

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="det-forma-fixa" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                        Forma
                      </label>
                      <select
                        id="det-forma-fixa"
                        value={formaPgto}
                        onChange={(e) => setFormaPgto(e.target.value as FormaPagamento)}
                        className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                        style={{ borderColor: 'var(--p-border-strong)' }}
                      >
                        <option value="Pix">Pix</option>
                        <option value="Dinheiro">Dinheiro</option>
                        <option value="Transferência">Transferência</option>
                        <option value="Outro">Outro</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="det-data-fixa" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                        Data do pagamento
                      </label>
                      <input
                        id="det-data-fixa"
                        type="date"
                        value={dataPgto}
                        onChange={(e) => setDataPgto(e.target.value)}
                        className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                        style={{ borderColor: 'var(--p-border-strong)' }}
                      />
                    </div>
                  </div>

                  {renderCodigoComprovanteField(
                    'det-codigo-pix-fixa',
                    'Código do comprovante / ID PIX (opcional — evita baixa duplicada)',
                  )}

                  {valorPagoDividaCents > 0 && (
                    <p className="tabular-nums text-xs font-medium" style={{ color: 'var(--p-ink)' }}>
                      {valorPagoDividaCents >= emprestimo.valorEmprestado
                        ? 'Vai quitar a dívida inteira e mover o contrato para Quitados.'
                        : `Após este pagamento, faltará pagar ${formatBRL(emprestimo.valorEmprestado - valorPagoDividaCents)}.`}
                    </p>
                  )}

                  {erroDividaPgto && (
                    <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                      {erroDividaPgto}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (valorPagoDividaCents <= 0) {
                        setErroDividaPgto('Informe quanto o cliente pagou em R$.');
                        return;
                      }
                      onReceberDividaFixa(
                        emprestimo.id,
                        valorPagoDividaCents,
                        formaPgto,
                        dataPgto,
                        '',
                        codigoComprovanteInput.trim() || undefined,
                      );
                    }}
                    className="ui-transition inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold"
                    style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {valorPagoDividaCents >= emprestimo.valorEmprestado
                      ? `Quitar Dívida de Vez (${formatBRL(emprestimo.valorEmprestado)})`
                      : 'Registrar Pagamento (Abater)'}
                  </button>
                </div>
              ) : (
                <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                  Baixa de pagamentos restrita ao perfil autorizado.
                </p>
              )}
            </section>
          ) : (
            <section
              aria-label="Recebimento do mês"
              className="rounded-xl border p-4"
              style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Juro de {compLabel}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                    >
                      <MessageCircle className="h-4 w-4" />
                      {pagamentoMes ? 'Enviar Recibo' : 'Cobrar no WhatsApp'}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                    style={{ borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiadoMsg ? 'Copiado!' : 'Copiar nº'}
                  </button>
                </div>
              </div>

            {pagamentoMes ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-3" style={{ borderColor: 'var(--p-success-border)' }}>
                <div className="text-sm">
                  <p className="font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                    Recebido em {formatDateBR(pagamentoMes.dataPagamento)} ({pagamentoMes.formaPagamento})
                  </p>
                  <p className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
                    Valor recebido: {formatBRL(pagamentoMes.valorPago, ocultarValores)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenReceipt && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenReceipt({
                          id: pagamentoMes.id,
                          tipo: 'juro_mensal',
                          ledgerName,
                          emprestimoId: emprestimo.id,
                          competencia: pagamentoMes.competencia,
                          clienteNome: cliente.nome,
                          clienteTelefone: cliente.telefone,
                          valorPagoCents: pagamentoMes.valorPago,
                          diaVencimento: emprestimo.diaVencimento,
                          competenciaLabel: formatCompetenciaLabel(pagamentoMes.competencia),
                          dataPagamentoISO: pagamentoMes.dataPagamento,
                          formaPagamento: pagamentoMes.formaPagamento,
                        })
                      }
                      className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                    >
                      <ReceiptText className="h-3.5 w-3.5" />
                      Comprovante
                    </button>
                  )}
                  {canReverseInterest && (
                    <button
                      type="button"
                      onClick={() => onEstornarJuro(emprestimo.id, competencia)}
                      className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-[#fee2e2]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-danger-ink)' }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Desfazer Pagamento
                    </button>
                  )}
                </div>
              </div>
            ) : emprestimo.status === 'ativo' ? (
              canReceiveInterest ? (
                <div className="mt-3 space-y-3">
                  {encargosAtraso.totalEncargosCents > 0 && (
                    <div
                      className="space-y-2 rounded-lg border p-3 text-xs"
                      style={{ backgroundColor: 'var(--p-warn-bg)', borderColor: 'var(--p-warn-border)', color: 'var(--p-warn-ink)' }}
                    >
                      <p className="tabular-nums font-semibold">
                        Atraso de {encargosAtraso.diasAtraso} dia(s): Base {formatBRL(encargosAtraso.valorBaseCents)} + Encargos{' '}
                        {formatBRL(encargosAtraso.totalEncargosCents)} = Sugestão {formatBRL(encargosAtraso.totalSugeridoCents)}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setUsarEncargosAtraso(false)}
                          className="min-h-8 rounded-full border px-3 py-1 font-semibold"
                          style={{
                            borderColor: !usarEncargosAtraso ? 'var(--p-action)' : 'var(--p-border-strong)',
                            backgroundColor: !usarEncargosAtraso ? 'var(--p-action)' : '#ffffff',
                            color: !usarEncargosAtraso ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                          }}
                        >
                          Manter normal ({formatBRL(emprestimo.juroMensalValor)})
                        </button>
                        <button
                          type="button"
                          onClick={() => setUsarEncargosAtraso(true)}
                          className="min-h-8 rounded-full border px-3 py-1 font-semibold"
                          style={{
                            borderColor: usarEncargosAtraso ? 'var(--p-action)' : 'var(--p-border-strong)',
                            backgroundColor: usarEncargosAtraso ? 'var(--p-action)' : '#ffffff',
                            color: usarEncargosAtraso ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                          }}
                        >
                          Aplicar com encargos ({formatBRL(encargosAtraso.totalSugeridoCents)})
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label htmlFor="det-forma-pgto" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                        Forma de recebimento
                      </label>
                      <select
                        id="det-forma-pgto"
                        value={formaPgto}
                        onChange={(e) => setFormaPgto(e.target.value as FormaPagamento)}
                        className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                        style={{ borderColor: 'var(--p-border-strong)' }}
                      >
                        <option value="Pix">Pix</option>
                        <option value="Dinheiro">Dinheiro</option>
                        <option value="Transferência">Transferência</option>
                        <option value="Outro">Outro</option>
                      </select>
                    </div>
                    <div className="flex-1">
                      <label htmlFor="det-data-pgto" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                        Data do pagamento
                      </label>
                      <input
                        id="det-data-pgto"
                        type="date"
                        value={dataPgto}
                        onChange={(e) => setDataPgto(e.target.value)}
                        className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                        style={{ borderColor: 'var(--p-border-strong)' }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onReceberJuro(
                          emprestimo.id,
                          competencia,
                          formaPgto,
                          valorReceberComOuSemEncargos,
                          dataPgto,
                          codigoComprovanteInput.trim() || undefined,
                        )
                      }
                      className="ui-transition inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {usarEncargosAtraso && encargosAtraso.totalEncargosCents > 0
                        ? `Receber (${formatBRL(valorReceberComOuSemEncargos)})`
                        : 'Receber Juro'}
                    </button>
                  </div>

                  {renderCodigoComprovanteField(
                    'det-codigo-pix-juro',
                    'Código do comprovante / ID PIX (opcional — evita lançar 2x o mesmo comprovante)',
                  )}
                </div>
              ) : (
                <p className="mt-2 text-xs" style={{ color: 'var(--p-muted)' }}>
                  Baixa de juros restrita ao perfil autorizado.
                </p>
              )
            ) : (
              <p className="mt-2 text-sm" style={{ color: 'var(--p-muted)' }}>
                Contrato já quitado em {emprestimo.dataQuitacao ? formatDateBR(emprestimo.dataQuitacao) : 'data não informada'}.
              </p>
            )}
          </section>
          )}
            </>
          )}

          {activeTab === 'capital' && (
            <>
              {/* Ações sobre o Valor Emprestado (Capital) e Renegociação */}
              {emprestimo.status === 'ativo' && canEditCapital && (
            <CapitalMovementsSection
              open={open}
              emprestimo={emprestimo}
              fixa={fixa}
              ocultarValores={ocultarValores}
              canCreateLoan={canCreateLoan}
              onAporteCapital={onAporteCapital}
              onAbaterCapital={onAbaterCapital}
              onQuitarEmprestimo={onQuitarEmprestimo}
              onRenegociarContrato={onRenegociarContrato}
            />
          )}

              {/* Edição rápida dos dados do cliente e contrato */}
          {(canEditCapital || canDeleteRecords) && (
            <form onSubmit={handleSalvarCadastro} className="space-y-3 border-t pt-5" style={{ borderColor: 'var(--p-border)' }}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                Dados do Cliente e Vencimento
              </h3>
              {salvoMsg && <span className="text-xs font-semibold" style={{ color: 'var(--p-success-ink)' }}>{salvoMsg}</span>}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-nome" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                  Nome
                </label>
                <input
                  id="edit-nome"
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
              <div>
                <label htmlFor="edit-ref" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                  Apelido / Referência
                </label>
                <input
                  id="edit-ref"
                  type="text"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
              <div>
                <label htmlFor="edit-tel" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                  Telefone / WhatsApp
                </label>
                <input
                  id="edit-tel"
                  type="tel"
                  inputMode="numeric"
                  value={telefone}
                  onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
              <div>
                <label htmlFor="edit-cpf" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                  CPF
                </label>
                <input
                  id="edit-cpf"
                  type="text"
                  inputMode="numeric"
                  value={cpfInput}
                  onChange={(e) => {
                    setCpfEditErro('');
                    setCpfInput(formatCpfBR(e.target.value));
                  }}
                  placeholder="000.000.000-00"
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: cpfEditErro ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
                />
                {cpfEditErro && <p className="mt-1 text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>{cpfEditErro}</p>}
              </div>
              <div>
                <label htmlFor="edit-endereco" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                  Endereço / Cidade
                </label>
                <input
                  id="edit-endereco"
                  type="text"
                  value={enderecoInput}
                  onChange={(e) => setEnderecoInput(e.target.value)}
                  placeholder="Rua, bairro ou cidade"
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
              {fixa ? (
                <div>
                  <label htmlFor="edit-prazo-combinado" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                    Prazo combinado (opcional)
                  </label>
                  <input
                    id="edit-prazo-combinado"
                    type="date"
                    value={dataVencimentoCombinada}
                    onChange={(e) => setDataVencimentoCombinada(e.target.value)}
                    className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-2.5 py-2 text-base sm:text-sm"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="edit-dia" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                      Dia Vence
                    </label>
                    <select
                      id="edit-dia"
                      value={diaVencimento}
                      onChange={(e) => setDiaVencimento(e.target.value)}
                      className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-2 py-2 text-base sm:text-sm"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    >
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={String(d)}>
                          {padDia(d)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="edit-juro" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                      Juro/Mês (R$)
                    </label>
                    <input
                      id="edit-juro"
                      type="text"
                      inputMode="decimal"
                      value={juroInput}
                      onChange={(e) => setJuroInput(e.target.value)}
                      className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-2 py-2 text-base sm:text-sm"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="edit-obs" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                Observações
              </label>
              <input
                id="edit-obs"
                type="text"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-multa" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                  Multa fixa atraso (R$, opcional)
                </label>
                <input
                  id="edit-multa"
                  type="text"
                  inputMode="decimal"
                  value={multaAtrasoInput}
                  onChange={(e) => setMultaAtrasoInput(e.target.value)}
                  placeholder="Ex: 50,00"
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
              <div>
                <label htmlFor="edit-juro-dia" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                  Juro por dia atraso (%, opcional)
                </label>
                <input
                  id="edit-juro-dia"
                  type="text"
                  inputMode="decimal"
                  value={juroDiaAtrasoInput}
                  onChange={(e) => setJuroDiaAtrasoInput(e.target.value)}
                  placeholder="Ex: 0,5"
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {canDeleteRecords ? (
                <button
                  type="button"
                  onClick={() => setConfirmExcluir((v) => !v)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold hover:bg-[#fee2e2]"
                  style={{ color: 'var(--p-danger-ink)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Excluir contrato
                </button>
              ) : (
                <span />
              )}

              {canEditCapital && (
                <button
                  type="submit"
                  className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  <Save className="h-3.5 w-3.5" />
                  Salvar Alterações
                </button>
              )}
            </div>

            {confirmExcluir && (
              <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--p-danger-bg)', borderColor: 'var(--p-danger-border)' }}>
                <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                  Tem certeza que deseja excluir este empréstimo permanentemente? Se o cliente apenas pagou tudo, prefira &ldquo;Quitar Tudo&rdquo;.
                </p>
                <div className="mt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmExcluir(false)}
                    className="min-h-9 rounded-lg border bg-white px-3 py-1 text-xs font-semibold"
                    style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onExcluirEmprestimo(emprestimo.id);
                      onClose();
                    }}
                    className="min-h-9 rounded-lg px-3 py-1 text-xs font-semibold text-white"
                    style={{ backgroundColor: 'var(--p-danger-ink)' }}
                  >
                    Excluir Agora
                  </button>
                </div>
              </div>
            )}
            </form>
          )}

          {/* Transferir contrato entre cadernetas (somente Admin) */}
          {isAdmin && onTransferContract && (
            <TransferContractSection
              open={open}
              emprestimoId={emprestimo.id}
              destinationLedgers={destinationLedgers}
              onTransferContract={onTransferContract}
            />
          )}
            </>
          )}

          {/* Portal do Cliente, Termo Jurídico, Anexos e Histórico */}
          {activeTab === 'historico' && (
            <>
              <section
                aria-label="Termo de empréstimo jurídico"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
                style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border-strong)' }}
              >
                <div className="min-w-0 flex-1">
                  <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    <FileSignature className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                    Termo de Empréstimo (A4)
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--p-muted)' }}>
                    {emprestimo.termoCodigo
                      ? `Emitido (${emprestimo.termoCodigo}) • ${cliente.cpf ? `CPF ${formatCpfBR(cliente.cpf)}` : 'sem CPF'}`
                      : 'Gere o documento particular (CPF opcional), cláusulas e assinaturas.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTermModalOpen(true)}
                  className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                >
                  <FileSignature className="h-3.5 w-3.5" />
                  <span>{emprestimo.termoCodigo ? 'Abrir / Imprimir Termo' : 'Gerar Termo'}</span>
                </button>
              </section>

              <LoanDocumentsSection
                ledgerId={currentLedgerId}
                emprestimoId={emprestimo.id}
                clienteId={cliente.id}
                storageMode={storageMode}
                canUpload={canCreateLoan || canEditCapital}
                canDelete={canEditCapital || canDeleteRecords}
              />

              <ClientPortalShareCard
                clienteId={cliente.id}
                clienteNome={cliente.nome}
                clienteTelefone={cliente.telefone}
                ledgerId={currentLedgerId}
                storageMode={storageMode}
                pixEnabled={pixEnabled}
                defaultRequireLast4={defaultRequireLast4}
                canManagePortal={canManagePortal}
              />

              <PaymentHistorySection
                emprestimo={emprestimo}
                cliente={cliente}
                fixa={fixa}
                ledgerName={ledgerName}
                ocultarValores={ocultarValores}
                podeEstornarUltimoMov={podeEstornarUltimoMov}
                ultimoMovimentoDivida={ultimoMovimentoDivida}
                buildMovReceipt={buildMovReceipt}
                onOpenReceipt={onOpenReceipt}
                onEstornarMovimentoDividaFixa={onEstornarMovimentoDividaFixa}
              />
            </>
          )}
        </div>
      </div>
      </div>

      {onSaveTermInfo && (
        <LoanTermModal
          open={termModalOpen}
          emprestimo={emprestimo}
          cliente={cliente}
          credorConfig={credorConfig}
          pixConfig={pixConfig}
          ledgerName={ledgerName}
          onClose={() => setTermModalOpen(false)}
          onSaveTermInfo={onSaveTermInfo}
        />
      )}
    </>
  );
}
