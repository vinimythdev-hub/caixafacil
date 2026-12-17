import { useEffect, useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import type { LedgerItem } from '../../domain/api';

interface TransferContractSectionProps {
  open: boolean;
  emprestimoId: string;
  destinationLedgers: LedgerItem[];
  onTransferContract: (emprestimoId: string, targetLedgerId: string) => Promise<void> | void;
}

export function TransferContractSection({
  open,
  emprestimoId,
  destinationLedgers,
  onTransferContract,
}: TransferContractSectionProps) {
  const [targetLedgerId, setTargetLedgerId] = useState('');
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTargetLedgerId('');
    setConfirmTransfer(false);
    setTransferBusy(false);
  }, [open, emprestimoId]);

  if (destinationLedgers.length === 0) return null;

  return (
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
          className="min-h-11 flex-1 rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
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
                  await onTransferContract(emprestimoId, targetLedgerId);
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
  );
}
