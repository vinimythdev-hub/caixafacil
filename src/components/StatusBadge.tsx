import type { StatusCobrancaMes } from '../domain/types';

interface StatusBadgeProps {
  status: StatusCobrancaMes;
  diasAtraso?: number;
}

export function StatusBadge({ status, diasAtraso = 0 }: StatusBadgeProps) {
  if (status === 'pago') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums"
        style={{
          backgroundColor: 'var(--p-success-bg)',
          color: 'var(--p-success-ink)',
          borderColor: 'var(--p-success-border)',
        }}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
        Pago
      </span>
    );
  }

  if (status === 'vence_hoje') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums"
        style={{
          backgroundColor: 'var(--p-warn-bg)',
          color: 'var(--p-warn-ink)',
          borderColor: 'var(--p-warn-border)',
        }}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
        Vence hoje
      </span>
    );
  }

  if (status === 'atrasado') {
    const label = diasAtraso === 1 ? 'Atrasado 1 dia' : `Atrasado ${diasAtraso} dias`;
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums"
        style={{
          backgroundColor: 'var(--p-danger-bg)',
          color: 'var(--p-danger-ink)',
          borderColor: 'var(--p-danger-border)',
        }}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
        {label}
      </span>
    );
  }

  if (status === 'quitado') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
        style={{
          backgroundColor: 'var(--p-surface)',
          color: 'var(--p-muted)',
          borderColor: 'var(--p-border-strong)',
        }}
      >
        Quitado
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium"
      style={{
        backgroundColor: 'var(--p-surface)',
        color: 'var(--p-ink)',
        borderColor: 'var(--p-border)',
      }}
    >
      A vencer
    </span>
  );
}
