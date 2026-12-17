import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Copy,
  Link2,
  MessageCircle,
  MinusCircle,
  PlusCircle,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { LedgerItem, StorageMode } from '../domain/api';
import type { ReceiptData } from '../domain/receipt';
import { ClientPortalShareCard } from './ClientPortalShareCard';
import {
  avaliarPontualidadeCliente,
  calcularEncargosAtraso,
  calcularJuroPorPercentual,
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
  Emprestimo,
  FormaPagamento,
  ModalidadeContrato,
  PagamentoJuro,
  StatusCobrancaMes,
} from '../domain/types';
import { StatusBadge } from './StatusBadge';

type AcaoCapitalModo = null | 'aporte' | 'abatimento' | 'quitar' | 'excluir';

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
  onClose: () => void;
  onOpenContrato?: (emprestimoId: string) => void;
  onOpenReceipt?: (receipt: ReceiptData) => void;
  onAtualizarCadastro: (payload: {
    clienteId: string;
    emprestimoId: string;
    nome: string;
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
  onClose,
  onOpenContrato,
  onOpenReceipt,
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
  const [referencia, setReferencia] = useState('');
  const [telefone, setTelefone] = useState('');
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

  const [modoAcao, setModoAcao] = useState<AcaoCapitalModo>(null);
  const [valorMovInput, setValorMovInput] = useState('');
  const [novoJuroMovInput, setNovoJuroMovInput] = useState('');
  const [dataMovInput, setDataMovInput] = useState(getTodayISO());
  const [obsMovInput, setObsMovInput] = useState('');
  const [erroMov, setErroMov] = useState('');
  const [targetLedgerId, setTargetLedgerId] = useState('');
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [multaAtrasoInput, setMultaAtrasoInput] = useState('');
  const [juroDiaAtrasoInput, setJuroDiaAtrasoInput] = useState('');
  const [usarEncargosAtraso, setUsarEncargosAtraso] = useState(false);

  const [renegOpen, setRenegOpen] = useState(false);
  const [renegModalidade, setRenegModalidade] = useState<ModalidadeContrato>('divida_fixa');
  const [renegValorInput, setRenegValorInput] = useState('');
  const [renegDia, setRenegDia] = useState('10');
  const [renegJuroInput, setRenegJuroInput] = useState('');
  const [renegPrazo, setRenegPrazo] = useState('');
  const [renegData, setRenegData] = useState(getTodayISO());
  const [renegObs, setRenegObs] = useState('');
  const [renegErro, setRenegErro] = useState('');

  const destinationLedgers = availableLedgers.filter((l) => !l.archived && l.id !== currentLedgerId);

  useEffect(() => {
    if (!open || !emprestimo || !cliente) return;
    setNome(cliente.nome);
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
    setModoAcao(null);
    setValorMovInput('');
    setNovoJuroMovInput('');
    setDataMovInput(getTodayISO());
    setDataPgto(getTodayISO());
    setCodigoComprovanteInput('');
    setObsMovInput('');
    setErroMov('');
    setTargetLedgerId('');
    setConfirmTransfer(false);
    setTransferBusy(false);
    setMultaAtrasoInput(emprestimo.multaAtrasoCents ? formatBRLPlain(emprestimo.multaAtrasoCents) : '');
    setJuroDiaAtrasoInput(emprestimo.juroDiarioAtrasoPercent ? String(emprestimo.juroDiarioAtrasoPercent).replace('.', ',') : '');
    setUsarEncargosAtraso(false);
    setRenegOpen(false);
    setRenegModalidade(isDividaFixa(emprestimo) ? 'juros_mensais' : 'divida_fixa');
    setRenegValorInput(formatBRLPlain(emprestimo.valorEmprestado));
    setRenegDia(String(emprestimo.diaVencimento));
    setRenegJuroInput(emprestimo.juroMensalValor > 0 ? formatBRLPlain(emprestimo.juroMensalValor) : '');
    setRenegPrazo('');
    setRenegData(getTodayISO());
    setRenegObs('');
    setRenegErro('');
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
        className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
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

    const multaCents = parseBRLToCents(multaAtrasoInput);
    const juroDiaNum = Number.parseFloat(juroDiaAtrasoInput.replace(',', '.'));

    onAtualizarCadastro({
      clienteId: cliente.id,
      emprestimoId: emprestimo.id,
      nome: nome.trim(),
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

  const abrirModoCapital = (modo: AcaoCapitalModo) => {
    setModoAcao(modo);
    setValorMovInput('');
    setNovoJuroMovInput('');
    setDataMovInput(getTodayISO());
    setObsMovInput('');
    setErroMov('');
  };

  const valorMovCents = parseBRLToCents(valorMovInput);
  const capitalPreview =
    modoAcao === 'aporte'
      ? emprestimo.valorEmprestado + valorMovCents
      : modoAcao === 'abatimento'
        ? Math.max(0, emprestimo.valorEmprestado - valorMovCents)
        : emprestimo.valorEmprestado;
  const juroSugeridoPreview =
    valorMovCents > 0 ? calcularJuroPorPercentual(capitalPreview, emprestimo.taxaMensalPercent) : emprestimo.juroMensalValor;

  const confirmarAcaoCapital = () => {
    setErroMov('');
    if (modoAcao === 'aporte') {
      if (valorMovCents <= 0) {
        setErroMov('Informe quanto está acrescentando ao empréstimo.');
        return;
      }
      const juroCustom = novoJuroMovInput.trim() ? parseBRLToCents(novoJuroMovInput) : undefined;
      onAporteCapital(emprestimo.id, valorMovCents, juroCustom, dataMovInput, obsMovInput.trim());
      setModoAcao(null);
      return;
    }

    if (modoAcao === 'abatimento') {
      if (valorMovCents <= 0) {
        setErroMov('Informe quanto o cliente está abatendo do valor emprestado.');
        return;
      }
      const juroCustom = novoJuroMovInput.trim() ? parseBRLToCents(novoJuroMovInput) : undefined;
      onAbaterCapital(emprestimo.id, valorMovCents, juroCustom, dataMovInput, obsMovInput.trim());
      setModoAcao(null);
      return;
    }

    if (modoAcao === 'quitar') {
      onQuitarEmprestimo(emprestimo.id, dataMovInput, obsMovInput.trim() || 'Quitação total do contrato');
      setModoAcao(null);
      return;
    }

    if (modoAcao === 'excluir') {
      onExcluirEmprestimo(emprestimo.id);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-detalhes-emprestimo"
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

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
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
                        className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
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
                        className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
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
                        className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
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
                        className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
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

          {/* Ações sobre o Valor Emprestado (Capital) */}
          {emprestimo.status === 'ativo' && canEditCapital && (
            <section aria-label="Movimentações no valor emprestado" className="space-y-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                {fixa ? 'Acrescentar Valor à Dívida' : 'Alterar Valor Emprestado ou Quitar'}
              </h3>
              <div className={`grid grid-cols-1 gap-2 ${fixa ? '' : 'sm:grid-cols-3'}`}>
                <button
                  type="button"
                  onClick={() => abrirModoCapital(modoAcao === 'aporte' ? null : 'aporte')}
                  className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                  style={{
                    borderColor: modoAcao === 'aporte' ? 'var(--p-action)' : 'var(--p-border-strong)',
                    backgroundColor: modoAcao === 'aporte' ? 'var(--p-surface)' : '#ffffff',
                    color: 'var(--p-ink-strong)',
                  }}
                >
                  <PlusCircle className="h-4 w-4" />
                  {fixa ? 'Somar Mais à Dívida (+)' : 'Emprestar Mais'}
                </button>
                {!fixa && (
                  <>
                    <button
                      type="button"
                      onClick={() => abrirModoCapital(modoAcao === 'abatimento' ? null : 'abatimento')}
                      className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{
                        borderColor: modoAcao === 'abatimento' ? 'var(--p-action)' : 'var(--p-border-strong)',
                        backgroundColor: modoAcao === 'abatimento' ? 'var(--p-surface)' : '#ffffff',
                        color: 'var(--p-ink-strong)',
                      }}
                    >
                      <MinusCircle className="h-4 w-4" />
                      Abater Valor
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirModoCapital(modoAcao === 'quitar' ? null : 'quitar')}
                      className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-[#dcfce7]"
                      style={{
                        borderColor: 'var(--p-success-border)',
                        backgroundColor: modoAcao === 'quitar' ? 'var(--p-success-bg)' : '#ffffff',
                        color: 'var(--p-success-ink)',
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Quitar Tudo
                    </button>
                  </>
                )}
              </div>

              {modoAcao && modoAcao !== 'excluir' && (
                <div className="space-y-3 rounded-xl border p-4" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border-strong)' }}>
                  {(modoAcao === 'aporte' || modoAcao === 'abatimento') && (
                    <>
                      <div className={`grid grid-cols-1 gap-3 ${fixa ? '' : 'sm:grid-cols-2'}`}>
                        <div>
                          <label htmlFor="mov-valor" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                            {modoAcao === 'aporte'
                              ? fixa
                                ? 'Quanto acrescentar à dívida (R$)'
                                : 'Quanto está emprestando a mais (R$)'
                              : 'Quanto o cliente devolveu do capital (R$)'}
                          </label>
                          <input
                            id="mov-valor"
                            type="text"
                            inputMode="decimal"
                            value={valorMovInput}
                            onChange={(e) => setValorMovInput(e.target.value)}
                            placeholder="Ex: 1.000,00"
                            className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm font-semibold"
                            style={{ borderColor: 'var(--p-border-strong)' }}
                          />
                        </div>
                        {!fixa && (
                          <div>
                            <label htmlFor="mov-novo-juro" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                              Novo juro mensal (opcional)
                            </label>
                            <input
                              id="mov-novo-juro"
                              type="text"
                              inputMode="decimal"
                              value={novoJuroMovInput}
                              onChange={(e) => setNovoJuroMovInput(e.target.value)}
                              placeholder={`Sugestão: ${formatBRLPlain(juroSugeridoPreview)}`}
                              className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                              style={{ borderColor: 'var(--p-border-strong)' }}
                            />
                          </div>
                        )}
                      </div>
                      {valorMovCents > 0 && (
                        <p className="tabular-nums text-xs font-medium" style={{ color: 'var(--p-ink)' }}>
                          {fixa ? (
                            <>
                              Novo saldo da dívida será: <strong>{formatBRL(capitalPreview)}</strong> (sem juros)
                            </>
                          ) : (
                            <>
                              Novo valor emprestado será: <strong>{formatBRL(capitalPreview)}</strong> • Juro:{' '}
                              <strong>
                                {novoJuroMovInput.trim() ? formatBRL(parseBRLToCents(novoJuroMovInput)) : formatBRL(juroSugeridoPreview)}
                              </strong>
                            </>
                          )}
                        </p>
                      )}
                    </>
                  )}

                  {modoAcao === 'quitar' && (
                    <p className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
                      Confirmar a quitação total de <strong>{formatBRL(emprestimo.valorEmprestado, ocultarValores)}</strong>? O contrato irá para a aba{' '}
                      <strong>Quitados</strong> sem apagar o histórico.
                    </p>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="mov-data" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                        Data
                      </label>
                      <input
                        id="mov-data"
                        type="date"
                        value={dataMovInput}
                        onChange={(e) => setDataMovInput(e.target.value)}
                        className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                        style={{ borderColor: 'var(--p-border-strong)' }}
                      />
                    </div>
                    <div>
                      <label htmlFor="mov-obs" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                        Observação
                      </label>
                      <input
                        id="mov-obs"
                        type="text"
                        value={obsMovInput}
                        onChange={(e) => setObsMovInput(e.target.value)}
                        placeholder="Opcional"
                        className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                        style={{ borderColor: 'var(--p-border-strong)' }}
                      />
                    </div>
                  </div>

                  {erroMov && <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>{erroMov}</p>}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setModoAcao(null)}
                      className="min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={confirmarAcaoCapital}
                      className="min-h-10 rounded-lg px-4 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      Confirmar
                    </button>
                  </div>
                </div>
              )}

              {canCreateLoan && onRenegociarContrato && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRenegOpen((v) => !v);
                      setRenegErro('');
                    }}
                    className="ui-transition inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                    style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {renegOpen ? 'Fechar Renegociação' : 'Renegociar Contrato (Trocar Modalidade)'}
                  </button>

                  {renegOpen && (
                    <div
                      className="mt-3 space-y-3 rounded-xl border p-4"
                      style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border-strong)' }}
                    >
                      <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                        Encerra este contrato como renegociado e cria o novo acordo mantendo o vínculo histórico entre os dois.
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setRenegModalidade('divida_fixa')}
                          className="min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold"
                          style={{
                            borderColor: renegModalidade === 'divida_fixa' ? 'var(--p-action)' : 'var(--p-border-strong)',
                            backgroundColor: renegModalidade === 'divida_fixa' ? 'var(--p-action)' : '#ffffff',
                            color: renegModalidade === 'divida_fixa' ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                          }}
                        >
                          Dívida Sem Juros
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenegModalidade('juros_mensais')}
                          className="min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold"
                          style={{
                            borderColor: renegModalidade === 'juros_mensais' ? 'var(--p-action)' : 'var(--p-border-strong)',
                            backgroundColor: renegModalidade === 'juros_mensais' ? 'var(--p-action)' : '#ffffff',
                            color: renegModalidade === 'juros_mensais' ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                          }}
                        >
                          Com Juros Mensais
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="reneg-valor" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                            Valor combinado do novo acordo (R$)
                          </label>
                          <input
                            id="reneg-valor"
                            type="text"
                            inputMode="decimal"
                            value={renegValorInput}
                            onChange={(e) => setRenegValorInput(e.target.value)}
                            className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm font-semibold"
                            style={{ borderColor: 'var(--p-border-strong)' }}
                          />
                        </div>

                        {renegModalidade === 'juros_mensais' ? (
                          <div>
                            <label htmlFor="reneg-juro" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                              Novo juro mensal (R$)
                            </label>
                            <input
                              id="reneg-juro"
                              type="text"
                              inputMode="decimal"
                              value={renegJuroInput}
                              onChange={(e) => setRenegJuroInput(e.target.value)}
                              placeholder="Ex: 500,00"
                              className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm font-semibold"
                              style={{ borderColor: 'var(--p-border-strong)' }}
                            />
                          </div>
                        ) : (
                          <div>
                            <label htmlFor="reneg-prazo" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                              Prazo combinado (Opcional)
                            </label>
                            <input
                              id="reneg-prazo"
                              type="date"
                              value={renegPrazo}
                              onChange={(e) => setRenegPrazo(e.target.value)}
                              className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                              style={{ borderColor: 'var(--p-border-strong)' }}
                            />
                          </div>
                        )}

                        {renegModalidade === 'juros_mensais' && (
                          <div>
                            <label htmlFor="reneg-dia" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                              Dia de vencimento
                            </label>
                            <select
                              id="reneg-dia"
                              value={renegDia}
                              onChange={(e) => setRenegDia(e.target.value)}
                              className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                              style={{ borderColor: 'var(--p-border-strong)' }}
                            >
                              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                                <option key={d} value={String(d)}>
                                  {padDia(d)}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div>
                          <label htmlFor="reneg-data" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                            Data da renegociação
                          </label>
                          <input
                            id="reneg-data"
                            type="date"
                            value={renegData}
                            onChange={(e) => setRenegData(e.target.value)}
                            className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                            style={{ borderColor: 'var(--p-border-strong)' }}
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="reneg-obs" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                          Observação do acordo (Opcional)
                        </label>
                        <input
                          id="reneg-obs"
                          type="text"
                          value={renegObs}
                          onChange={(e) => setRenegObs(e.target.value)}
                          placeholder="Ex: Parcelamento acordado sem novos juros"
                          className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                          style={{ borderColor: 'var(--p-border-strong)' }}
                        />
                      </div>

                      {renegErro && (
                        <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                          {renegErro}
                        </p>
                      )}

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setRenegOpen(false)}
                          className="min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: 'var(--p-border-strong)' }}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const valorNovo = parseBRLToCents(renegValorInput);
                            const juroNovo = renegModalidade === 'juros_mensais' ? parseBRLToCents(renegJuroInput) : 0;
                            if (valorNovo <= 0) {
                              setRenegErro('Informe o valor combinado do novo acordo.');
                              return;
                            }
                            if (renegModalidade === 'juros_mensais' && juroNovo <= 0) {
                              setRenegErro('Informe o valor do novo juro mensal em R$.');
                              return;
                            }
                            onRenegociarContrato({
                              emprestimoId: emprestimo.id,
                              novaModalidade: renegModalidade,
                              novoValorPrincipalCents: valorNovo,
                              diaVencimento: Number(renegDia) || emprestimo.diaVencimento,
                              novoJuroMensalCents: juroNovo,
                              dataRenegociacao: renegData,
                              dataVencimentoCombinada: renegModalidade === 'divida_fixa' && renegPrazo ? renegPrazo : undefined,
                              observacao: renegObs.trim(),
                            });
                            setRenegOpen(false);
                          }}
                          className="min-h-10 rounded-lg px-4 py-1.5 text-xs font-semibold"
                          style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                        >
                          Confirmar Renegociação
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Portal do Cliente e Pagamento Pix */}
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
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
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
                    className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-2.5 py-2 text-sm"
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
                      className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-2 py-2 text-sm"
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
                      className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-2 py-2 text-sm"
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
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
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
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {canDeleteRecords ? (
                <button
                  type="button"
                  onClick={() => abrirModoCapital(modoAcao === 'excluir' ? null : 'excluir')}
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

            {modoAcao === 'excluir' && (
              <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--p-danger-bg)', borderColor: 'var(--p-danger-border)' }}>
                <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                  Tem certeza que deseja excluir este empréstimo permanentemente? Se o cliente apenas pagou tudo, prefira &ldquo;Quitar Tudo&rdquo;.
                </p>
                <div className="mt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModoAcao(null)}
                    className="min-h-9 rounded-lg border bg-white px-3 py-1 text-xs font-semibold"
                    style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={confirmarAcaoCapital}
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
          {isAdmin && onTransferContract && destinationLedgers.length > 0 && (
            <section
              aria-label="Transferir contrato de caderneta"
              className="space-y-3 rounded-xl border p-4"
              style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
            >
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                <div>
                  <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    Mover para Outra Caderneta
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                    Transfere este contrato e todo o histórico dele para outra caderneta ativa.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  aria-label="Selecionar caderneta de destino"
                  value={targetLedgerId}
                  onChange={(e) => {
                    setTargetLedgerId(e.target.value);
                    setConfirmTransfer(false);
                  }}
                  className="min-h-11 flex-1 rounded-lg border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                >
                  <option value="">Escolha a caderneta de destino...</option>
                  {destinationLedgers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>

                {!confirmTransfer ? (
                  <button
                    type="button"
                    disabled={!targetLedgerId || transferBusy}
                    onClick={() => setConfirmTransfer(true)}
                    className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-4 py-2 text-xs font-semibold hover:bg-[#ebf0ee] disabled:cursor-not-allowed disabled:opacity-45"
                    style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    Transferir
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={transferBusy}
                      onClick={() => setConfirmTransfer(false)}
                      className="min-h-11 rounded-lg border bg-white px-3 py-2 text-xs font-semibold"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={transferBusy}
                      onClick={async () => {
                        if (!targetLedgerId) return;
                        setTransferBusy(true);
                        try {
                          await onTransferContract(emprestimo.id, targetLedgerId);
                        } finally {
                          setTransferBusy(false);
                          setConfirmTransfer(false);
                        }
                      }}
                      className="min-h-11 rounded-lg px-4 py-2 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      Confirmar Envio
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Histórico de movimentos e pagamentos */}
          <section aria-label="Histórico do contrato" className="space-y-3 border-t pt-5" style={{ borderColor: 'var(--p-border)' }}>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              Histórico de Movimentações e Juros
            </h3>

            {emprestimo.movimentosCapital.length === 0 && emprestimo.pagamentosJuros.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                Nenhuma movimentação registrada ainda.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {[...emprestimo.movimentosCapital]
                  .reverse()
                  .map((mov) => {
                    const labels = fixa
                      ? {
                          inicial: 'Dívida inicial (sem juros)',
                          aporte: 'Acréscimo na dívida (+)',
                          abatimento: 'Pagamento parcial (-)',
                          quitacao: 'Quitação total da dívida',
                        }
                      : {
                          inicial: 'Empréstimo inicial',
                          aporte: 'Emprestou mais (+)',
                          abatimento: 'Abateu capital (-)',
                          quitacao: 'Quitação total',
                        };
                    const isLastReversible =
                      podeEstornarUltimoMov && ultimoMovimentoDivida?.id === mov.id;
                    const movReceipt = onOpenReceipt ? buildMovReceipt(mov) : null;
                    return (
                      <div
                        key={mov.id}
                        className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                        style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
                      >
                        <div>
                          <span className="font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                            {labels[mov.tipo]}
                          </span>
                          <span className="tabular-nums ml-2" style={{ color: 'var(--p-muted)' }}>
                            {formatDateBR(mov.data)}
                          </span>
                          {mov.observacao && <p style={{ color: 'var(--p-muted)' }}>{mov.observacao}</p>}
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="tabular-nums text-right">
                            <div className="font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                              {formatBRL(mov.valorMovimento, ocultarValores)}
                            </div>
                            <div style={{ color: 'var(--p-muted)' }}>Saldo: {formatBRL(mov.capitalDepois, ocultarValores)}</div>
                          </div>
                          {movReceipt && onOpenReceipt && (
                            <button
                              type="button"
                              title="Ver comprovante deste pagamento"
                              onClick={() => onOpenReceipt(movReceipt)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border bg-white px-2 text-[11px] font-semibold hover:bg-[#ebf0ee]"
                              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                            >
                              <ReceiptText className="h-3.5 w-3.5" />
                              <span>Recibo</span>
                            </button>
                          )}
                          {isLastReversible && (
                            <button
                              type="button"
                              title="Desfazer este pagamento"
                              onClick={() => onEstornarMovimentoDividaFixa?.(emprestimo.id, mov.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border bg-white hover:bg-[#fee2e2]"
                              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-danger-ink)' }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                {[...emprestimo.pagamentosJuros]
                  .reverse()
                  .map((pg) => (
                    <div
                      key={pg.id}
                      className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                      style={{ backgroundColor: '#ffffff', borderColor: 'var(--p-success-border)' }}
                    >
                      <div>
                        <span className="font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                          Juro pago ({formatCompetenciaLabel(pg.competencia)})
                        </span>
                        <span className="tabular-nums ml-2" style={{ color: 'var(--p-muted)' }}>
                          em {formatDateBR(pg.dataPagamento)} • {pg.formaPagamento}
                          {pg.codigoComprovante ? ` • ID: ${pg.codigoComprovante}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="tabular-nums font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                          {formatBRL(pg.valorPago, ocultarValores)}
                        </div>
                        {onOpenReceipt && (
                          <button
                            type="button"
                            title="Ver comprovante deste pagamento"
                            onClick={() =>
                              onOpenReceipt({
                                id: pg.id,
                                tipo: 'juro_mensal',
                                ledgerName,
                                emprestimoId: emprestimo.id,
                                competencia: pg.competencia,
                                clienteNome: cliente.nome,
                                clienteTelefone: cliente.telefone,
                                valorPagoCents: pg.valorPago,
                                diaVencimento: emprestimo.diaVencimento,
                                competenciaLabel: formatCompetenciaLabel(pg.competencia),
                                dataPagamentoISO: pg.dataPagamento,
                                formaPagamento: pg.formaPagamento,
                              })
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-md border bg-white px-2 text-[11px] font-semibold hover:bg-[#ebf0ee]"
                            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                          >
                            <ReceiptText className="h-3.5 w-3.5" />
                            <span>Recibo</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
