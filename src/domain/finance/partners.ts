import type { MovimentoCaixaAvulso, SocioCaderneta } from '../types';
import type { ResumoFluxoCaixa } from './cashflow';

export interface DistribuicaoSocioItem {
  socio: SocioCaderneta;
  percentualEfetivo: number;
  valorCabivelCents: number;
  jaRetiradoCents: number;
  saldoRetirarCents: number;
}

export interface DistribuicaoSociosResumo {
  lucroBrutoCents: number;
  despesasOperacionaisCents: number;
  lucroLiquidoDistribuivelCents: number;
  totalCapitalAportadoCents: number;
  itens: DistribuicaoSocioItem[];
}

export function calcularDistribuicaoSocios(
  socios: SocioCaderneta[] | undefined,
  resumoFluxo: Pick<ResumoFluxoCaixa, 'jurosRecebidosCents'>,
  movimentosCaixaPeriodo: MovimentoCaixaAvulso[],
): DistribuicaoSociosResumo {
  const ativos = (socios ?? []).filter((s) => s.ativo);
  const lucroBrutoCents = Math.max(0, resumoFluxo.jurosRecebidosCents);
  const despesasOperacionaisCents = movimentosCaixaPeriodo
    .filter((m) => m.tipo === 'saida' && m.categoria === 'despesa')
    .reduce((acc, m) => acc + m.valorCents, 0);
  const lucroLiquidoDistribuivelCents = Math.max(0, lucroBrutoCents - despesasOperacionaisCents);
  const totalCapitalAportadoCents = ativos.reduce((acc, s) => acc + Math.max(0, s.capitalAportadoCents), 0);

  if (ativos.length === 0) {
    return {
      lucroBrutoCents,
      despesasOperacionaisCents,
      lucroLiquidoDistribuivelCents,
      totalCapitalAportadoCents: 0,
      itens: [],
    };
  }

  const overrides = ativos.map((s) => s.percentualLucroOverride);
  const hasAnyOverride = overrides.some((v) => typeof v === 'number');
  const rawPercents: number[] = new Array(ativos.length).fill(0);

  if (hasAnyOverride) {
    const fixedSum = overrides.reduce<number>((acc, v) => acc + (typeof v === 'number' ? Math.max(0, v) : 0), 0);
    if (fixedSum >= 100 || overrides.every((v) => typeof v === 'number')) {
      const denom = fixedSum > 0 ? fixedSum : 1;
      ativos.forEach((_s, idx) => {
        const val = overrides[idx];
        rawPercents[idx] = typeof val === 'number' ? (Math.max(0, val) / denom) * 100 : 0;
      });
    } else {
      const remainingPct = Math.max(0, 100 - fixedSum);
      const nonOverrideCapital = ativos.reduce(
        (acc, s, idx) => acc + (typeof overrides[idx] === 'number' ? 0 : Math.max(0, s.capitalAportadoCents)),
        0,
      );
      const nonOverrideCount = ativos.filter((_s, idx) => typeof overrides[idx] !== 'number').length;
      ativos.forEach((s, idx) => {
        const val = overrides[idx];
        if (typeof val === 'number') {
          rawPercents[idx] = Math.max(0, val);
        } else if (nonOverrideCapital > 0) {
          rawPercents[idx] = (Math.max(0, s.capitalAportadoCents) / nonOverrideCapital) * remainingPct;
        } else {
          rawPercents[idx] = nonOverrideCount > 0 ? remainingPct / nonOverrideCount : 0;
        }
      });
    }
  } else if (totalCapitalAportadoCents > 0) {
    ativos.forEach((s, idx) => {
      rawPercents[idx] = (Math.max(0, s.capitalAportadoCents) / totalCapitalAportadoCents) * 100;
    });
  } else {
    ativos.forEach((_s, idx) => {
      rawPercents[idx] = 100 / ativos.length;
    });
  }

  // Alocação exata de centavos via Largest Remainder (método Hamilton)
  const exactCents = rawPercents.map((p) => (lucroLiquidoDistribuivelCents * p) / 100);
  const floorCents = exactCents.map((v) => Math.floor(v));
  let remainder = lucroLiquidoDistribuivelCents - floorCents.reduce((a, b) => a + b, 0);
  if (remainder > 0) {
    const order = exactCents
      .map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
    for (let i = 0; i < order.length && remainder > 0; i += 1) {
      floorCents[order[i].idx] += 1;
      remainder -= 1;
    }
  }

  const retiradasPorSocio = new Map<string, number>();
  for (const m of movimentosCaixaPeriodo) {
    if (m.tipo === 'saida' && m.categoria === 'retirada_lucro' && m.socioId) {
      retiradasPorSocio.set(m.socioId, (retiradasPorSocio.get(m.socioId) ?? 0) + m.valorCents);
    }
  }

  const itens: DistribuicaoSocioItem[] = ativos.map((socio, idx) => {
    const valorCabivelCents = floorCents[idx];
    const jaRetiradoCents = retiradasPorSocio.get(socio.id) ?? 0;
    return {
      socio,
      percentualEfetivo: Number(rawPercents[idx].toFixed(2)),
      valorCabivelCents,
      jaRetiradoCents,
      saldoRetirarCents: valorCabivelCents - jaRetiradoCents,
    };
  });

  return {
    lucroBrutoCents,
    despesasOperacionaisCents,
    lucroLiquidoDistribuivelCents,
    totalCapitalAportadoCents,
    itens,
  };
}
