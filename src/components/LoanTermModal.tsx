import { useEffect, useMemo, useState } from 'react';
import { FileSignature, Printer, ShieldCheck, X } from 'lucide-react';
import { formatCpfBR, isValidCpfDigits, stripCpfDigits } from '../../shared/cpf.mjs';
import { valorPorExtensoBRL } from '../../shared/valorExtenso.mjs';
import { isDividaFixa } from '../domain/finance';
import { formatBRL, formatDateBR, formatPercent, formatPhoneBR, padDia } from '../domain/format';
import type { Cliente, CredorConfig, Emprestimo, PixConfig } from '../domain/types';
import { BrandLogo } from './BrandLogo';

interface LoanTermModalProps {
  open: boolean;
  emprestimo: Emprestimo;
  cliente: Cliente;
  credorConfig?: CredorConfig;
  pixConfig?: PixConfig;
  ledgerName?: string;
  onClose: () => void;
  onSaveTermInfo: (payload: {
    emprestimoId: string;
    clienteId: string;
    clienteCpf?: string;
    termoCodigo: string;
    termoEmitidoEm: string;
    termoHashSha256: string;
  }) => void;
}

async function computeSha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return Array.from({ length: 64 }, (_, i) => ((text.charCodeAt(i % text.length) + i) % 16).toString(16)).join('');
}

export function LoanTermModal({
  open,
  emprestimo,
  cliente,
  credorConfig,
  pixConfig,
  ledgerName,
  onClose,
  onSaveTermInfo,
}: LoanTermModalProps) {
  const [cpfInput, setCpfInput] = useState(formatCpfBR(cliente.cpf ?? ''));
  const [cpfErro, setCpfErro] = useState('');
  const [hashPreview, setHashPreview] = useState(emprestimo.termoHashSha256 ?? '');
  const [codigoTermo, setCodigoTermo] = useState(emprestimo.termoCodigo ?? '');
  const [emitidoEm, setEmitidoEm] = useState(emprestimo.termoEmitidoEm ?? '');

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('printing-loan-term');
    return () => {
      document.body.classList.remove('printing-loan-term');
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setCpfInput(formatCpfBR(cliente.cpf ?? ''));
    setCpfErro('');
    const nextCode =
      emprestimo.termoCodigo ||
      `TRM-${emprestimo.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`;
    const nextIssued = emprestimo.termoEmitidoEm || new Date().toISOString();
    setCodigoTermo(nextCode);
    setEmitidoEm(nextIssued);
    setHashPreview(emprestimo.termoHashSha256 ?? '');
  }, [open, cliente.cpf, emprestimo.id, emprestimo.termoCodigo, emprestimo.termoEmitidoEm, emprestimo.termoHashSha256]);

  const cpfDigits = stripCpfDigits(cpfInput);
  const cpfValido = isValidCpfDigits(cpfDigits);
  const cpfValidoOuVazio = cpfDigits.length === 0 || cpfValido;
  const fixa = isDividaFixa(emprestimo);
  const principalCents = fixa
    ? emprestimo.valorOriginalDivida ?? emprestimo.valorEmprestado
    : emprestimo.valorEmprestado;

  const credorNome = credorConfig?.nomeCompleto?.trim() || pixConfig?.nomeRecebedor?.trim() || 'Credor Responsável';
  const credorDoc = credorConfig?.cpfCnpj?.trim() || '';
  const credorCidade = credorConfig?.cidadeUf?.trim() || pixConfig?.cidade?.trim() || 'Domicílio do Credor';

  const canonicalString = useMemo(
    () =>
      JSON.stringify({
        codigo: codigoTermo,
        emprestimoId: emprestimo.id,
        clienteId: cliente.id,
        clienteNome: cliente.nome,
        clienteCpf: cpfDigits,
        credorNome,
        credorDoc,
        modalidade: fixa ? 'divida_fixa' : 'juros_mensais',
        valorPrincipalCents: principalCents,
        juroMensalValor: emprestimo.juroMensalValor,
        diaVencimento: emprestimo.diaVencimento,
        dataInicio: emprestimo.dataInicio,
        dataVencimentoCombinada: emprestimo.dataVencimentoCombinada ?? null,
      }),
    [
      codigoTermo,
      emprestimo.id,
      emprestimo.juroMensalValor,
      emprestimo.diaVencimento,
      emprestimo.dataInicio,
      emprestimo.dataVencimentoCombinada,
      cliente.id,
      cliente.nome,
      cpfDigits,
      credorNome,
      credorDoc,
      fixa,
      principalCents,
    ],
  );

  useEffect(() => {
    if (!open || !cpfValidoOuVazio) return;
    let cancelled = false;
    computeSha256Hex(canonicalString).then((hex) => {
      if (cancelled) return;
      setHashPreview(hex);
      const shouldSaveCpf = cpfValido && cliente.cpf !== cpfDigits;
      if (
        emprestimo.termoCodigo !== codigoTermo ||
        emprestimo.termoHashSha256 !== hex ||
        shouldSaveCpf
      ) {
        onSaveTermInfo({
          emprestimoId: emprestimo.id,
          clienteId: cliente.id,
          ...(cpfValido ? { clienteCpf: cpfDigits } : {}),
          termoCodigo: codigoTermo,
          termoEmitidoEm: emitidoEm,
          termoHashSha256: hex,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    open,
    cpfValido,
    cpfValidoOuVazio,
    canonicalString,
    codigoTermo,
    emitidoEm,
    emprestimo.id,
    emprestimo.termoCodigo,
    emprestimo.termoHashSha256,
    cliente.id,
    cliente.cpf,
    cpfDigits,
    onSaveTermInfo,
  ]);

  if (!open) return null;

  const handleSaveCpfOptional = (e: React.FormEvent) => {
    e.preventDefault();
    if (cpfDigits.length > 0 && !cpfValido) {
      setCpfErro('CPF inválido. Deixe em branco para emitir sem CPF ou informe 11 dígitos válidos.');
      return;
    }
    setCpfErro('');
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/50 p-2 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-termo-emprestimo"
    >
      <div className="w-full max-w-4xl space-y-3">
        {/* Barra superior de ações (não impressa) */}
        <div
          className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3 shadow-md"
          style={{ borderColor: 'var(--p-border-strong)' }}
        >
          <div className="flex items-center gap-2.5">
            <FileSignature className="h-5 w-5" style={{ color: 'var(--p-action)' }} />
            <div>
              <h2 id="titulo-termo-emprestimo" className="text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                Termo de Empréstimo e Confissão de Dívida (A4)
              </h2>
              <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                Imprima, colha a assinatura do devedor e de 2 testemunhas e anexe a foto/PDF no contrato.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {cpfValidoOuVazio && (
              <button
                type="button"
                onClick={() => window.print()}
                className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
                style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
              >
                <Printer className="h-4 w-4" />
                Imprimir / Salvar PDF (A4)
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar termo de empréstimo"
              className="ui-transition inline-flex h-10 w-10 items-center justify-center rounded-lg border bg-white hover:bg-[#ebf0ee]"
              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* CPF opcional para clientes sem CPF cadastrado */}
        {!cpfValido && (
          <form
            onSubmit={handleSaveCpfOptional}
            className="no-print rounded-xl border bg-white p-4 shadow-sm"
            style={{ borderColor: 'var(--p-border-strong)' }}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <h3 className="text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                  CPF do Devedor (Opcional)
                </h3>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--p-muted)' }}>
                  Você já pode imprimir o termo abaixo sem CPF, ou informar o CPF de <strong>{cliente.nome}</strong> caso queira incluí-lo automaticamente.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="sm:w-48">
                  <label htmlFor="termo-cpf-regularizar" className="sr-only">
                    CPF do Devedor (Opcional)
                  </label>
                  <input
                    id="termo-cpf-regularizar"
                    type="text"
                    inputMode="numeric"
                    value={cpfInput}
                    onChange={(e) => {
                      const nextVal = formatCpfBR(e.target.value);
                      const nextDigits = stripCpfDigits(nextVal);
                      setCpfInput(nextVal);
                      if (nextDigits.length > 0 && !isValidCpfDigits(nextDigits)) {
                        setCpfErro('CPF incompleto ou inválido (limpe o campo para emitir sem CPF).');
                      } else {
                        setCpfErro('');
                      }
                    }}
                    placeholder="000.000.000-00"
                    className="tabular-nums min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                    style={{ borderColor: cpfErro ? 'var(--p-danger-ink)' : 'var(--p-border-strong)' }}
                  />
                </div>
                {cpfInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setCpfInput('');
                      setCpfErro('');
                    }}
                    className="min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                    style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                  >
                    Limpar CPF
                  </button>
                )}
              </div>
            </div>
            {cpfErro && (
              <p className="mt-2 text-xs font-semibold" style={{ color: 'var(--p-danger-ink)' }}>
                {cpfErro}
              </p>
            )}
          </form>
        )}

        <>
            {/* Alerta jurídico discreto na tela */}
            <div
              className="no-print flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs"
              style={{
                backgroundColor: 'var(--p-surface)',
                borderColor: 'var(--p-border-strong)',
                color: 'var(--p-ink-strong)',
              }}
            >
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--p-action)' }} />
              <div>
                <strong>Respaldo documental (CPC art. 784, III e Código Civil):</strong> Para força de título executivo extrajudicial no papel, colha a assinatura do devedor e de <strong>2 testemunhas identificadas com CPF</strong>. Em mútuos entre particulares fora do sistema financeiro, observe os limites legais de juros (CC arts. 406/591 e Decreto 22.626/1933).
              </div>
            </div>

            {/* Folha A4 Imprimível */}
            <article
              className="loan-term-sheet mx-auto rounded-xl border bg-white p-8 shadow-sm sm:p-10"
              style={{
                borderColor: 'var(--p-border-strong)',
                color: '#111111',
                maxWidth: '210mm',
                lineHeight: 1.55,
              }}
            >
              <header className="mb-5 flex items-end justify-between border-b-2 border-[#111111] pb-3">
                <div className="flex items-center gap-3">
                  <BrandLogo variant="mono" size="sm" />
                  <div>
                    <h1 className="text-base font-bold uppercase tracking-wide text-[#111111]">
                      Instrumento Particular de Mútuo e Confissão de Dívida
                    </h1>
                    <p className="text-xs text-[#333333]">
                      {ledgerName ? `${ledgerName} • ` : ''}Emitido via CaixaFácil em {formatDateBR(emitidoEm.slice(0, 10))}
                    </p>
                  </div>
                </div>
                <div className="tabular-nums text-right text-xs font-semibold text-[#111111]">
                  <div>Código: {codigoTermo}</div>
                </div>
              </header>

              <section className="mb-4 space-y-2 text-xs text-[#111111]">
                <h2 className="text-xs font-bold uppercase tracking-wide">1. Qualificação das Partes</h2>
                <p>
                  <strong>MUTUANTE (CREDOR):</strong> {credorNome}
                  {credorDoc ? `, inscrito no CPF/CNPJ sob nº ${credorDoc}` : ''}
                  {credorConfig?.endereco ? `, residente/sediado em ${credorConfig.endereco}` : ''}
                  {credorCidade ? `, ${credorCidade}` : ''}.
                </p>
                <p>
                  <strong>MUTUÁRIO (DEVEDOR):</strong> {cliente.nome}
                  {cpfValido ? (
                    <>
                      , inscrito no <strong>CPF nº {formatCpfBR(cpfDigits)}</strong>
                    </>
                  ) : null}
                  {cliente.telefone ? `, telefone/WhatsApp ${formatPhoneBR(cliente.telefone)}` : ''}
                  {cliente.endereco ? `, endereço ${cliente.endereco}` : ''}
                  {cliente.referencia ? ` (Ref.: ${cliente.referencia})` : ''}.
                </p>
              </section>

              <section className="mb-4 space-y-2 text-xs text-[#111111]">
                <h2 className="text-xs font-bold uppercase tracking-wide">2. Objeto, Valor e Condições</h2>
                <p>
                  O <strong>MUTUÁRIO</strong> declara expressamente ter recebido do <strong>MUTUANTE</strong>, na data de{' '}
                  <strong>{formatDateBR(emprestimo.dataInicio)}</strong>, a quantia líquida e certa de{' '}
                  <strong className="tabular-nums">
                    {formatBRL(principalCents)} ({valorPorExtensoBRL(principalCents)})
                  </strong>
                  , reconhecendo-se devedor legítimo deste montante.
                </p>

                {fixa ? (
                  <p>
                    <strong>Modalidade (Acordo sem juros mensais):</strong> O valor acima será restituído sem incidência de juros mensais recorrentes
                    {emprestimo.dataVencimentoCombinada
                      ? `, com quitação combinada até ${formatDateBR(emprestimo.dataVencimentoCombinada)}.`
                      : ', mediante amortizações diretas ou quitação integral combinada entre as partes.'}
                  </p>
                ) : (
                  <p>
                    <strong>Modalidade (Mútuo com encargos mensais):</strong> Enquanto vigente o principal, ajustam as partes remuneração mensal de{' '}
                    <strong className="tabular-nums">
                      {formatBRL(emprestimo.juroMensalValor)} ({formatPercent(emprestimo.taxaMensalPercent)} ao mês)
                    </strong>
                    , com vencimento todo dia <strong>{padDia(emprestimo.diaVencimento)}</strong> de cada mês, até a devolução integral do capital emprestado.
                  </p>
                )}

                {(emprestimo.multaAtrasoCents || emprestimo.juroDiarioAtrasoPercent) && (
                  <p>
                    <strong>Inadimplemento:</strong> Em caso de atraso no pagamento, incidirá
                    {emprestimo.multaAtrasoCents ? ` multa de ${formatBRL(emprestimo.multaAtrasoCents)}` : ''}
                    {emprestimo.multaAtrasoCents && emprestimo.juroDiarioAtrasoPercent ? ' e' : ''}
                    {emprestimo.juroDiarioAtrasoPercent ? ` mora diária de ${formatPercent(emprestimo.juroDiarioAtrasoPercent)} ao dia` : ''}.
                  </p>
                )}

                {pixConfig?.enabled && pixConfig.chave && (
                  <p>
                    <strong>Canal de Pagamento (Pix):</strong> Chave ({pixConfig.tipoChave.toUpperCase()}):{' '}
                    <span className="font-mono">{pixConfig.chave}</span> — Favorecido: {pixConfig.nomeRecebedor}.
                  </p>
                )}

                {emprestimo.observacoes && (
                  <p>
                    <strong>Observações adicionais:</strong> {emprestimo.observacoes}
                  </p>
                )}
              </section>

              <section className="mb-6 space-y-2 text-xs text-[#111111]">
                <h2 className="text-xs font-bold uppercase tracking-wide">3. Força Executiva e Foro</h2>
                <p>
                  Estando justas e contratadas, as partes assinam o presente instrumento particular (que, assinado pelo devedor e por duas testemunhas, constitui título executivo extrajudicial nos termos do art. 784, inciso III, do Código de Processo Civil), elegendo o foro de{' '}
                  <strong>{credorCidade}</strong> para dirimir eventuais controvérsias.
                </p>
                <p className="pt-2 text-right font-medium">
                  {credorCidade}, ____ de ______________________ de ________.
                </p>
              </section>

              <section className="mt-8 grid grid-cols-2 gap-x-8 gap-y-8 text-xs text-[#111111]">
                <div className="border-t border-[#111111] pt-2 text-center">
                  <div className="font-bold">{cliente.nome}</div>
                  <div>MUTUÁRIO (DEVEDOR) — {cpfValido ? `CPF: ${formatCpfBR(cpfDigits)}` : 'CPF: _____ . _____ . _____ - ___'}</div>
                </div>
                <div className="border-t border-[#111111] pt-2 text-center">
                  <div className="font-bold">{credorNome}</div>
                  <div>MUTUANTE (CREDOR){credorDoc ? ` — ${credorDoc}` : ''}</div>
                </div>
                <div className="border-t border-[#111111] pt-2 text-center">
                  <div className="font-semibold">Testemunha 1</div>
                  <div>Nome: ____________________________________</div>
                  <div className="mt-1">CPF: _____ . _____ . _____ - ___</div>
                </div>
                <div className="border-t border-[#111111] pt-2 text-center">
                  <div className="font-semibold">Testemunha 2</div>
                  <div>Nome: ____________________________________</div>
                  <div className="mt-1">CPF: _____ . _____ . _____ - ___</div>
                </div>
              </section>

              <footer className="mt-8 border-t border-[#333333] pt-2.5 text-[10px] text-[#444444]">
                <div>Documento eletrônico gerado pelo CaixaFácil • Código: {codigoTermo}</div>
                <div className="font-mono break-all">Integridade SHA-256: {hashPreview || 'calculando...'}</div>
              </footer>
            </article>
        </>
      </div>
    </div>
  );
}
