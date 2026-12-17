import { useEffect, useState } from 'react';
import { CheckCircle2, MinusCircle, PlusCircle } from 'lucide-react';
import { calcularJuroPorPercentual, getTodayISO } from '../../domain/finance';
import { formatBRL, formatBRLPlain, parseBRLToCents } from '../../domain/format';
import type { Emprestimo, ModalidadeContrato } from '../../domain/types';
import { RenegociacaoSection } from './RenegociacaoSection';

type AcaoCapitalModo = null | 'aporte' | 'abatimento' | 'quitar';

interface CapitalMovementsSectionProps {
  open: boolean;
  emprestimo: Emprestimo;
  fixa: boolean;
  ocultarValores: boolean;
  canCreateLoan: boolean;
  onAporteCapital: (
    emprestimoId: string,
    valorAporteCents: number,
    novoJuroCents: number | undefined,
    data: string,
    obs: string,
  ) => void;
  onAbaterCapital: (
    emprestimoId: string,
    valorAbatidoCents: number,
    novoJuroCents: number | undefined,
    data: string,
    obs: string,
  ) => void;
  onQuitarEmprestimo: (emprestimoId: string, data: string, obs: string) => void;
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
}

export function CapitalMovementsSection({
  open,
  emprestimo,
  fixa,
  ocultarValores,
  canCreateLoan,
  onAporteCapital,
  onAbaterCapital,
  onQuitarEmprestimo,
  onRenegociarContrato,
}: CapitalMovementsSectionProps) {
  const [modoAcao, setModoAcao] = useState<AcaoCapitalModo>(null);
  const [valorMovInput, setValorMovInput] = useState('');
  const [novoJuroMovInput, setNovoJuroMovInput] = useState('');
  const [dataMovInput, setDataMovInput] = useState(getTodayISO());
  const [obsMovInput, setObsMovInput] = useState('');
  const [erroMov, setErroMov] = useState('');

  useEffect(() => {
    if (!open) return;
    setModoAcao(null);
    setValorMovInput('');
    setNovoJuroMovInput('');
    setDataMovInput(getTodayISO());
    setObsMovInput('');
    setErroMov('');
  }, [open, emprestimo]);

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
    valorMovCents > 0
      ? calcularJuroPorPercentual(capitalPreview, emprestimo.taxaMensalPercent)
      : emprestimo.juroMensalValor;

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
    }
  };

  return (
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

      {modoAcao && (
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
                    className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base font-semibold sm:text-sm"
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
                      className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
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
                className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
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
                className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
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
        <RenegociacaoSection
          open={open}
          emprestimo={emprestimo}
          onRenegociarContrato={onRenegociarContrato}
        />
      )}
    </section>
  );
}
