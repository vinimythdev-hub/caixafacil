import { useEffect, useState } from 'react';
import { X, Phone, Calendar, UserCheck, Percent, BadgeCheck, AlertTriangle } from 'lucide-react';
import { formatCpfBR, isValidCpfDigits, stripCpfDigits } from '../../shared/cpf.mjs';
import {
  avaliarPontualidadeCliente,
  calcularJuroPorPercentual,
  calcularPercentualPorJuro,
  getTodayISO,
} from '../domain/finance';
import { formatBRL, formatBRLPlain, formatPhoneBR, parseBRLToCents, stripDigits } from '../domain/format';
import type { Cliente, Emprestimo, ModalidadeContrato } from '../domain/types';
import { useDrawerClose } from '../hooks/useDrawerClose';

export interface NovoEmprestimoPayload {
  clienteExistenteId?: string;
  modalidade: ModalidadeContrato;
  nome: string;
  cpf?: string;
  endereco: string;
  referencia: string;
  telefone: string;
  diaVencimento: number;
  valorEmprestadoCents: number;
  juroMensalCents: number;
  taxaMensalPercent: number;
  dataInicio: string;
  dataVencimentoCombinada?: string;
  multaAtrasoCents?: number;
  juroDiarioAtrasoPercent?: number;
  observacoes: string;
}

interface NovoEmprestimoDrawerProps {
  open: boolean;
  clientes: Cliente[];
  emprestimos?: Emprestimo[];
  initialClienteId?: string;
  onClose: () => void;
  onSave: (payload: NovoEmprestimoPayload) => void;
}

export function NovoEmprestimoDrawer({
  open,
  clientes,
  emprestimos = [],
  initialClienteId,
  onClose,
  onSave,
}: NovoEmprestimoDrawerProps) {
  const [clienteExistenteId, setClienteExistenteId] = useState<string | undefined>(initialClienteId);
  const [modalidade, setModalidade] = useState<ModalidadeContrato>('juros_mensais');
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [endereco, setEndereco] = useState('');
  const [referencia, setReferencia] = useState('');
  const [telefone, setTelefone] = useState('');
  const [diaVencimento, setDiaVencimento] = useState('1');
  const [dataVencimentoCombinada, setDataVencimentoCombinada] = useState('');
  const [capitalInput, setCapitalInput] = useState('');
  const [juroInput, setJuroInput] = useState('');
  const [taxaInput, setTaxaInput] = useState('10');
  const [dataInicio, setDataInicio] = useState(getTodayISO());
  const [observacoes, setObservacoes] = useState('');
  const [mostrarEncargos, setMostrarEncargos] = useState(false);
  const [multaInput, setMultaInput] = useState('');
  const [juroDiaInput, setJuroDiaInput] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleBackdropClick = useDrawerClose(open, onClose);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setModalidade('juros_mensais');
    setDataInicio(getTodayISO());
    setDataVencimentoCombinada('');
    setCapitalInput('');
    setJuroInput('');
    setTaxaInput('10');
    setDiaVencimento(String(new Date().getDate()));
    setObservacoes('');
    setMostrarEncargos(false);
    setMultaInput('');
    setJuroDiaInput('');

    if (initialClienteId) {
      const cli = clientes.find((c) => c.id === initialClienteId);
      if (cli) {
        setClienteExistenteId(cli.id);
        setNome(cli.nome);
        setCpf(formatCpfBR(cli.cpf ?? ''));
        setEndereco(cli.endereco ?? '');
        setReferencia(cli.referencia ?? '');
        setTelefone(formatPhoneBR(cli.telefone));
        return;
      }
    }

    setClienteExistenteId(undefined);
    setNome('');
    setCpf('');
    setEndereco('');
    setReferencia('');
    setTelefone('');
  }, [open, initialClienteId, clientes]);

  if (!open) return null;

  const capitalCents = parseBRLToCents(capitalInput);
  const juroCents = parseBRLToCents(juroInput);

  const handleCapitalChange = (val: string) => {
    setCapitalInput(val);
    const cap = parseBRLToCents(val);
    const taxaNum = Number.parseFloat(taxaInput.replace(',', '.'));
    if (cap > 0 && Number.isFinite(taxaNum) && taxaNum > 0) {
      const juroCalc = calcularJuroPorPercentual(cap, taxaNum);
      setJuroInput(formatBRLPlain(juroCalc));
    }
  };

  const handleTaxaChange = (val: string) => {
    setTaxaInput(val);
    const taxaNum = Number.parseFloat(val.replace(',', '.'));
    if (capitalCents > 0 && Number.isFinite(taxaNum) && taxaNum >= 0) {
      const juroCalc = calcularJuroPorPercentual(capitalCents, taxaNum);
      setJuroInput(juroCalc > 0 ? formatBRLPlain(juroCalc) : '');
    }
  };

  const handleJuroChange = (val: string) => {
    setJuroInput(val);
    const juro = parseBRLToCents(val);
    if (capitalCents > 0 && juro >= 0) {
      const pct = calcularPercentualPorJuro(capitalCents, juro);
      setTaxaInput(pct > 0 ? String(pct).replace('.', ',') : '0');
    }
  };

  const applyQuickRate = (pct: number) => {
    setTaxaInput(String(pct));
    if (capitalCents > 0) {
      const juroCalc = calcularJuroPorPercentual(capitalCents, pct);
      setJuroInput(formatBRLPlain(juroCalc));
    }
  };

  const selectExistingClient = (id: string) => {
    if (!id) {
      setClienteExistenteId(undefined);
      return;
    }
    const cli = clientes.find((c) => c.id === id);
    if (!cli) return;
    setClienteExistenteId(cli.id);
    setNome(cli.nome);
    setCpf(formatCpfBR(cli.cpf ?? ''));
    setEndereco(cli.endereco ?? '');
    setReferencia(cli.referencia ?? '');
    setTelefone(formatPhoneBR(cli.telefone));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    const isFixa = modalidade === 'divida_fixa';

    if (!nome.trim()) {
      nextErrors.nome = 'Informe o nome do cliente.';
    }
    const cpfDigits = stripCpfDigits(cpf);
    if (cpfDigits.length > 0 && !isValidCpfDigits(cpfDigits)) {
      nextErrors.cpf = 'CPF inválido. Deixe em branco ou informe 11 dígitos válidos.';
    }
    const phoneDigits = stripDigits(telefone);
    if (phoneDigits.length > 0 && phoneDigits.length < 10) {
      nextErrors.telefone = 'Digite o telefone completo com DDD (ex: 11 99999-8888).';
    }
    const diaFromCombinada =
      isFixa && /^\d{4}-\d{2}-\d{2}$/.test(dataVencimentoCombinada)
        ? Number.parseInt(dataVencimentoCombinada.slice(8, 10), 10)
        : new Date().getDate();
    const diaNum = isFixa ? diaFromCombinada : Number.parseInt(diaVencimento, 10);
    if (!isFixa && (!Number.isFinite(diaNum) || diaNum < 1 || diaNum > 31)) {
      nextErrors.diaVencimento = 'Escolha um dia entre 01 e 31.';
    }
    if (capitalCents <= 0) {
      nextErrors.capital = isFixa ? 'Informe o valor total da dívida em R$.' : 'Informe o valor emprestado em R$.';
    }
    if (!isFixa && juroCents <= 0) {
      nextErrors.juro = 'Informe o juro mensal em R$ ou %.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const taxaFinal = isFixa ? 0 : calcularPercentualPorJuro(capitalCents, juroCents);
    const multaCents = parseBRLToCents(multaInput);
    const juroDiaNum = Number.parseFloat(juroDiaInput.replace(',', '.'));
    onSave({
      clienteExistenteId,
      modalidade,
      nome: nome.trim(),
      cpf: cpfDigits || undefined,
      endereco: endereco.trim(),
      referencia: referencia.trim(),
      telefone: stripDigits(telefone),
      diaVencimento: Math.min(31, Math.max(1, diaNum)),
      valorEmprestadoCents: capitalCents,
      juroMensalCents: isFixa ? 0 : juroCents,
      taxaMensalPercent: taxaFinal,
      dataInicio,
      dataVencimentoCombinada: isFixa && dataVencimentoCombinada ? dataVencimentoCombinada : undefined,
      multaAtrasoCents: multaCents > 0 ? multaCents : undefined,
      juroDiarioAtrasoPercent: Number.isFinite(juroDiaNum) && juroDiaNum > 0 ? Math.min(100, Number(juroDiaNum.toFixed(3))) : undefined,
      observacoes: observacoes.trim(),
    });
  };

  const clientePontualidade = clienteExistenteId ? avaliarPontualidadeCliente(clienteExistenteId, emprestimos) : null;
  const totalAtivoCliente = clienteExistenteId
    ? emprestimos.filter((e) => e.clienteId === clienteExistenteId && e.status === 'ativo').reduce((a, b) => a + b.valorEmprestado, 0)
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-novo-emprestimo"
      onClick={handleBackdropClick}
    >
      <div
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-lg flex-col overflow-hidden border-l shadow-xl"
        style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border-strong)' }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
        >
          <div>
            <h2 id="titulo-novo-emprestimo" className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              Novo Empréstimo
            </h2>
            <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
              Preencha como na agenda: cliente, telefone, dia e valores.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de novo empréstimo"
            className="ui-transition inline-flex h-11 w-11 items-center justify-center rounded-lg border hover:bg-white"
            style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto px-5 py-5">
          <div className="space-y-4">
            {/* Seletor de Modalidade */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--p-muted)' }}>
                Tipo de Cobrança
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo de cobrança">
                <button
                  type="button"
                  role="radio"
                  aria-checked={modalidade === 'juros_mensais'}
                  onClick={() => {
                    setModalidade('juros_mensais');
                    setErrors({});
                  }}
                  className="ui-transition flex min-h-12 items-start gap-2.5 rounded-xl border p-3 text-left"
                  style={{
                    borderColor: modalidade === 'juros_mensais' ? 'var(--p-action)' : 'var(--p-border-strong)',
                    backgroundColor: modalidade === 'juros_mensais' ? 'var(--p-surface)' : '#ffffff',
                  }}
                >
                  <Percent className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--p-action)' }} />
                  <span>
                    <span className="block text-xs font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                      Com Juros Mensais
                    </span>
                    <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                      Cobra juro mensal até devolver o valor
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={modalidade === 'divida_fixa'}
                  onClick={() => {
                    setModalidade('divida_fixa');
                    setErrors({});
                  }}
                  className="ui-transition flex min-h-12 items-start gap-2.5 rounded-xl border p-3 text-left"
                  style={{
                    borderColor: modalidade === 'divida_fixa' ? 'var(--p-action)' : 'var(--p-border-strong)',
                    backgroundColor: modalidade === 'divida_fixa' ? 'var(--p-surface)' : '#ffffff',
                  }}
                >
                  <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--p-action)' }} />
                  <span>
                    <span className="block text-xs font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                      Dívida Sem Juros
                    </span>
                    <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                      Valor fechado só para pagar e quitar
                    </span>
                  </span>
                </button>
              </div>
            </div>

            {clientes.length > 0 && (
              <div
                className="rounded-lg border p-3"
                style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
              >
                <label
                  htmlFor="select-cliente-existente"
                  className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium"
                  style={{ color: 'var(--p-muted)' }}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Já é cliente? (Opcional)
                </label>
                <select
                  id="select-cliente-existente"
                  value={clienteExistenteId ?? ''}
                  onChange={(e) => selectExistingClient(e.target.value)}
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  <option value="">Cadastrar cliente novo</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                      {c.referencia ? ` (${c.referencia})` : ''}
                    </option>
                  ))}
                </select>
                {clientePontualidade && (
                  <div
                    role="status"
                    className="tabular-nums mt-2.5 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
                    style={
                      clientePontualidade.nivel === 'atrasado_agora'
                        ? { backgroundColor: 'var(--p-danger-bg)', borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }
                        : clientePontualidade.nivel === 'pontual'
                          ? { backgroundColor: 'var(--p-success-bg)', borderColor: 'var(--p-success-border)', color: 'var(--p-success-ink)' }
                          : { backgroundColor: '#ffffff', borderColor: 'var(--p-border)', color: 'var(--p-ink)' }
                    }
                  >
                    {clientePontualidade.nivel === 'atrasado_agora' && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    <div>
                      <strong>Histórico: {clientePontualidade.label}</strong>
                      {totalAtivoCliente > 0 && ` • Já tem ${formatBRL(totalAtivoCliente)} em aberto`}
                      <span className="block opacity-90">{clientePontualidade.detalhe}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="novo-nome" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Nome do Cliente *
                </label>
                <input
                  id="novo-nome"
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex: Luciana"
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base"
                  style={{ borderColor: errors.nome ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
                />
                {errors.nome && <p className="mt-1 text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>{errors.nome}</p>}
              </div>

              <div>
                <label htmlFor="novo-referencia" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Apelido / Referência
                </label>
                <input
                  id="novo-referencia"
                  type="text"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  placeholder="Ex: Lanterneiro, Oficina"
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="novo-cpf" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  CPF do Cliente (Opcional)
                </label>
                <input
                  id="novo-cpf"
                  type="text"
                  inputMode="numeric"
                  value={cpf}
                  onChange={(e) => setCpf(formatCpfBR(e.target.value))}
                  placeholder="000.000.000-00"
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base"
                  style={{ borderColor: errors.cpf ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
                />
                {errors.cpf ? (
                  <p className="mt-1 text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>{errors.cpf}</p>
                ) : (
                  <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>Opcional; se preenchido, será validado e incluído no termo.</p>
                )}
              </div>

              <div>
                <label htmlFor="novo-endereco" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Endereço / Cidade (Opcional)
                </label>
                <input
                  id="novo-endereco"
                  type="text"
                  value={endereco}
                  onChange={(e) => setEndereco(e.target.value)}
                  placeholder="Rua, bairro ou cidade"
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="novo-telefone" className="mb-1.5 flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  <Phone className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                  Telefone / WhatsApp
                </label>
                <input
                  id="novo-telefone"
                  type="tel"
                  inputMode="numeric"
                  value={telefone}
                  onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                  placeholder="(11) 99999-8888"
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base"
                  style={{ borderColor: errors.telefone ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
                />
                {errors.telefone ? (
                  <p className="mt-1 text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>{errors.telefone}</p>
                ) : (
                  <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>Importante para cobrança rápida no WhatsApp.</p>
                )}
              </div>

              {modalidade === 'divida_fixa' ? (
                <div>
                  <label htmlFor="novo-prazo-combinado" className="mb-1.5 flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    <Calendar className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                    Prazo combinado para pagar (opcional)
                  </label>
                  <input
                    id="novo-prazo-combinado"
                    type="date"
                    value={dataVencimentoCombinada}
                    onChange={(e) => setDataVencimentoCombinada(e.target.value)}
                    className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                  <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
                    Deixe em branco se não houver data marcada.
                  </p>
                </div>
              ) : (
                <div>
                  <label htmlFor="novo-dia" className="mb-1.5 flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    <Calendar className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                    Dia que Vence o Juro *
                  </label>
                  <select
                    id="novo-dia"
                    value={diaVencimento}
                    onChange={(e) => setDiaVencimento(e.target.value)}
                    className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base"
                    style={{ borderColor: errors.diaVencimento ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={String(d)}>
                        Todo dia {String(d).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                  {errors.diaVencimento && (
                    <p className="mt-1 text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>{errors.diaVencimento}</p>
                  )}
                </div>
              )}
            </div>

            <div
              className="rounded-xl border p-4 space-y-4"
              style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
            >
              <div>
                <label htmlFor="novo-capital" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  {modalidade === 'divida_fixa' ? 'Valor da Dívida para Quitar (R$) *' : 'Valor Emprestado (R$) *'}
                </label>
                <input
                  id="novo-capital"
                  type="text"
                  inputMode="decimal"
                  value={capitalInput}
                  onChange={(e) => handleCapitalChange(e.target.value)}
                  placeholder={modalidade === 'divida_fixa' ? 'Ex: 20.000,00' : 'Ex: 7.000,00'}
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-lg font-semibold"
                  style={{ borderColor: errors.capital ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
                />
                {errors.capital && <p className="mt-1 text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>{errors.capital}</p>}
              </div>

              {modalidade === 'divida_fixa' ? (
                <div className="rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed" style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}>
                  <strong>Sem cobrança de juros mensais:</strong>{' '}
                  {capitalCents > 0
                    ? `O cliente deve ${formatBRL(capitalCents)} no total. Cada pagamento recebido abate direto da dívida até quitar de vez.`
                    : 'Digite o valor fechado que a pessoa precisa pagar para quitar de vez (à vista ou abatendo por partes).'}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="novo-juro" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                        Juro por Mês (R$) *
                      </label>
                      <input
                        id="novo-juro"
                        type="text"
                        inputMode="decimal"
                        value={juroInput}
                        onChange={(e) => handleJuroChange(e.target.value)}
                        placeholder="Ex: 1.400,00"
                        className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base font-semibold"
                        style={{ borderColor: errors.juro ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
                      />
                      {errors.juro && <p className="mt-1 text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>{errors.juro}</p>}
                    </div>

                    <div>
                      <label htmlFor="novo-taxa" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                        Ou Taxa (% ao mês)
                      </label>
                      <input
                        id="novo-taxa"
                        type="text"
                        inputMode="decimal"
                        value={taxaInput}
                        onChange={(e) => handleTaxaChange(e.target.value)}
                        placeholder="Ex: 20"
                        className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base"
                        style={{ borderColor: 'var(--p-border-strong)' }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                      Atalhos de taxa:
                    </span>
                    {[10, 15, 20].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyQuickRate(pct)}
                        className="ui-transition tabular-nums min-h-9 rounded-full border bg-white px-3 py-1 text-xs font-semibold hover:bg-[#ebf0ee]"
                        style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>

                  {capitalCents > 0 && juroCents > 0 && (
                    <p className="tabular-nums text-sm font-medium" style={{ color: 'var(--p-ink)' }}>
                      Resumo: Emprestado {formatBRL(capitalCents)} • Juro mensal de {formatBRL(juroCents)} todo dia{' '}
                      {String(Number(diaVencimento) || 1).padStart(2, '0')}.
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="novo-data-inicio" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Data de Início
                </label>
                <input
                  id="novo-data-inicio"
                  type="date"
                  value={dataInicio}
                  onChange={(e) => setDataInicio(e.target.value)}
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
              <div>
                <label htmlFor="novo-obs" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Observação (Opcional)
                </label>
                <input
                  id="novo-obs"
                  type="text"
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Ex: Combinado via Pix"
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
            </div>

            <div className="rounded-xl border p-3" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
              <button
                type="button"
                onClick={() => setMostrarEncargos((v) => !v)}
                className="flex w-full items-center justify-between text-left text-xs font-semibold"
                style={{ color: 'var(--p-ink-strong)' }}
              >
                <span>Multa e juro diário por atraso (Opcional)</span>
                <span style={{ color: 'var(--p-action)' }}>{mostrarEncargos ? 'Ocultar' : 'Configurar'}</span>
              </button>
              {mostrarEncargos && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="novo-multa" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                      Multa fixa por atraso (R$)
                    </label>
                    <input
                      id="novo-multa"
                      type="text"
                      inputMode="decimal"
                      value={multaInput}
                      onChange={(e) => setMultaInput(e.target.value)}
                      placeholder="Ex: 50,00"
                      className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    />
                  </div>
                  <div>
                    <label htmlFor="novo-juro-dia" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                      Juro por dia de atraso (%)
                    </label>
                    <input
                      id="novo-juro-dia"
                      type="text"
                      inputMode="decimal"
                      value={juroDiaInput}
                      onChange={(e) => setJuroDiaInput(e.target.value)}
                      placeholder="Ex: 0,5"
                      className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            className="mt-6 flex flex-col-reverse gap-3 border-t pt-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end"
            style={{ borderColor: 'var(--p-border)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="ui-transition min-h-11 rounded-lg border px-5 py-2.5 text-sm font-semibold hover:bg-[#ebf0ee]"
              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="ui-transition min-h-11 rounded-lg px-6 py-2.5 text-sm font-semibold"
              style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
            >
              {modalidade === 'divida_fixa' ? 'Salvar Dívida' : 'Salvar Empréstimo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
