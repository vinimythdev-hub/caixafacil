import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { getTodayISO, isDividaFixa } from '../../domain/finance';
import { formatBRLPlain, padDia, parseBRLToCents } from '../../domain/format';
import type { Emprestimo, ModalidadeContrato } from '../../domain/types';

interface RenegociacaoSectionProps {
  open: boolean;
  emprestimo: Emprestimo;
  onRenegociarContrato: (payload: {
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

export function RenegociacaoSection({
  open,
  emprestimo,
  onRenegociarContrato,
}: RenegociacaoSectionProps) {
  const [renegOpen, setRenegOpen] = useState(false);
  const [renegModalidade, setRenegModalidade] = useState<ModalidadeContrato>('divida_fixa');
  const [renegValorInput, setRenegValorInput] = useState('');
  const [renegDia, setRenegDia] = useState('10');
  const [renegJuroInput, setRenegJuroInput] = useState('');
  const [renegPrazo, setRenegPrazo] = useState('');
  const [renegData, setRenegData] = useState(getTodayISO());
  const [renegObs, setRenegObs] = useState('');
  const [renegErro, setRenegErro] = useState('');

  useEffect(() => {
    if (!open) return;
    setRenegOpen(false);
    setRenegModalidade(isDividaFixa(emprestimo) ? 'juros_mensais' : 'divida_fixa');
    setRenegValorInput(formatBRLPlain(emprestimo.valorEmprestado));
    setRenegDia(String(emprestimo.diaVencimento));
    setRenegJuroInput(emprestimo.juroMensalValor > 0 ? formatBRLPlain(emprestimo.juroMensalValor) : '');
    setRenegPrazo('');
    setRenegData(getTodayISO());
    setRenegObs('');
    setRenegErro('');
  }, [open, emprestimo]);

  return (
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
                className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base font-semibold sm:text-sm"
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
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base font-semibold sm:text-sm"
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
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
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
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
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
                className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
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
              className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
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
  );
}
