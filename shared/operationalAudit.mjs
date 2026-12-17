/**
 * Extrai eventos de auditoria operacional comparando o estado anterior e o próximo estado
 * de uma caderneta no servidor (PUT /api/state). Nunca confia em eventos enviados pelo cliente.
 */
export function extractOperationalAuditEvents(prevData, nextData, { ledgerId = '', ledgerName = '' } = {}) {
  const events = [];
  const prev = prevData && typeof prevData === 'object' ? prevData : {};
  const next = nextData && typeof nextData === 'object' ? nextData : {};

  const prevClientes = Array.isArray(prev.clientes) ? prev.clientes : [];
  const nextClientes = Array.isArray(next.clientes) ? next.clientes : [];
  const clienteNameMap = new Map();
  for (const c of prevClientes) {
    if (c?.id && c?.nome) clienteNameMap.set(c.id, c.nome);
  }
  for (const c of nextClientes) {
    if (c?.id && c?.nome) clienteNameMap.set(c.id, c.nome);
  }

  const prevEmps = Array.isArray(prev.emprestimos) ? prev.emprestimos : [];
  const nextEmps = Array.isArray(next.emprestimos) ? next.emprestimos : [];
  const prevEmpMap = new Map(prevEmps.map((e) => [e.id, e]));
  const nextEmpMap = new Map(nextEmps.map((e) => [e.id, e]));

  const baseCtx = {
    ...(ledgerId ? { ledgerId } : {}),
    ...(ledgerName ? { ledgerName } : {}),
  };

  // 1. Novos contratos criados ou renegociações
  for (const nextE of nextEmps) {
    if (prevEmpMap.has(nextE.id)) continue;
    const clienteNome = clienteNameMap.get(nextE.clienteId) ?? 'Cliente';
    const isReneg = Boolean(nextE.contratoOrigemId);
    events.push({
      action: isReneg ? 'CONTRACT_RENEGOTIATED' : 'CONTRACT_CREATED',
      targetUsername: ledgerName || ledgerId || 'caderneta',
      details: {
        ...baseCtx,
        clienteNome,
        emprestimoId: nextE.id,
        modalidade: nextE.modalidade === 'divida_fixa' ? 'divida_fixa' : 'juros_mensais',
        valorCents: Math.round(nextE.valorEmprestado ?? 0),
        ...(isReneg ? { contratoOrigemId: nextE.contratoOrigemId } : {}),
      },
    });
  }

  // 2. Contratos excluídos
  for (const prevE of prevEmps) {
    if (nextEmpMap.has(prevE.id)) continue;
    const clienteNome = clienteNameMap.get(prevE.clienteId) ?? 'Cliente';
    events.push({
      action: 'CONTRACT_DELETED',
      targetUsername: ledgerName || ledgerId || 'caderneta',
      details: {
        ...baseCtx,
        clienteNome,
        emprestimoId: prevE.id,
        valorCents: Math.round(prevE.valorEmprestado ?? 0),
      },
    });
  }

  // 3. Alterações dentro de contratos existentes (juros recebidos/estornados, movimentos de capital)
  for (const nextE of nextEmps) {
    const prevE = prevEmpMap.get(nextE.id);
    if (!prevE) continue;
    const clienteNome = clienteNameMap.get(nextE.clienteId) ?? 'Cliente';

    const prevPagos = new Map((prevE.pagamentosJuros ?? []).map((p) => [p.id, p]));
    const nextPagos = new Map((nextE.pagamentosJuros ?? []).map((p) => [p.id, p]));

    for (const [pgId, pg] of nextPagos) {
      if (!prevPagos.has(pgId)) {
        events.push({
          action: 'PAYMENT_RECEIVED',
          targetUsername: ledgerName || ledgerId || 'caderneta',
          details: {
            ...baseCtx,
            clienteNome,
            emprestimoId: nextE.id,
            competencia: pg.competencia,
            valorCents: Math.round(pg.valorPago ?? 0),
            formaPagamento: pg.formaPagamento,
            ...(pg.codigoComprovante ? { codigoComprovante: pg.codigoComprovante } : {}),
          },
        });
      }
    }

    for (const [pgId, pg] of prevPagos) {
      if (!nextPagos.has(pgId)) {
        events.push({
          action: 'PAYMENT_REVERSED',
          targetUsername: ledgerName || ledgerId || 'caderneta',
          details: {
            ...baseCtx,
            clienteNome,
            emprestimoId: nextE.id,
            competencia: pg.competencia,
            valorCents: Math.round(pg.valorPago ?? 0),
            formaPagamento: pg.formaPagamento,
          },
        });
      }
    }

    const prevMovs = new Map((prevE.movimentosCapital ?? []).map((m) => [m.id, m]));
    const nextMovs = new Map((nextE.movimentosCapital ?? []).map((m) => [m.id, m]));

    // Se o contrato foi encerrado agora por renegociação, já registramos CONTRACT_RENEGOTIATED no novo contrato
    const closedByReneg = !prevE.contratoDestinoId && Boolean(nextE.contratoDestinoId);

    for (const [movId, mov] of nextMovs) {
      if (prevMovs.has(movId)) continue;
      if (closedByReneg && mov.tipo === 'quitacao') continue;
      events.push({
        action: 'CAPITAL_MOVEMENT_ADDED',
        targetUsername: ledgerName || ledgerId || 'caderneta',
        details: {
          ...baseCtx,
          clienteNome,
          emprestimoId: nextE.id,
          tipoMovimento: mov.tipo,
          valorCents: Math.round(mov.valorMovimento ?? 0),
          ...(mov.formaPagamento ? { formaPagamento: mov.formaPagamento } : {}),
          ...(mov.codigoComprovante ? { codigoComprovante: mov.codigoComprovante } : {}),
        },
      });
    }

    for (const [movId, mov] of prevMovs) {
      if (!nextMovs.has(movId)) {
        events.push({
          action: 'PAYMENT_REVERSED',
          targetUsername: ledgerName || ledgerId || 'caderneta',
          details: {
            ...baseCtx,
            clienteNome,
            emprestimoId: nextE.id,
            tipoMovimento: mov.tipo,
            valorCents: Math.round(mov.valorMovimento ?? 0),
            note: `Movimento de capital (${mov.tipo}) estornado para ${clienteNome}`,
          },
        });
      }
    }
  }

  // 4. Lançamentos manuais de caixa (movimentosCaixa)
  const prevCaixa = Array.isArray(prev.movimentosCaixa) ? prev.movimentosCaixa : [];
  const nextCaixa = Array.isArray(next.movimentosCaixa) ? next.movimentosCaixa : [];
  const prevCaixaMap = new Map(prevCaixa.map((m) => [m.id, m]));
  const nextCaixaMap = new Map(nextCaixa.map((m) => [m.id, m]));

  for (const [cxId, cx] of nextCaixaMap) {
    if (!prevCaixaMap.has(cxId)) {
      events.push({
        action: 'MANUAL_CASH_ADDED',
        targetUsername: ledgerName || ledgerId || 'caderneta',
        details: {
          ...baseCtx,
          tipoCaixa: cx.tipo,
          categoria: cx.categoria,
          valorCents: Math.round(cx.valorCents ?? 0),
          descricao: cx.descricao,
        },
      });
    }
  }

  for (const [cxId, cx] of prevCaixaMap) {
    if (!nextCaixaMap.has(cxId)) {
      events.push({
        action: 'MANUAL_CASH_REMOVED',
        targetUsername: ledgerName || ledgerId || 'caderneta',
        details: {
          ...baseCtx,
          tipoCaixa: cx.tipo,
          categoria: cx.categoria,
          valorCents: Math.round(cx.valorCents ?? 0),
          descricao: cx.descricao,
        },
      });
    }
  }

  // 5. Configurações financeiras (meta mensal / sócios)
  const configChanged =
    (prev.metaMensalLucroCents ?? 0) !== (next.metaMensalLucroCents ?? 0) ||
    Boolean(prev.sociosAtivos) !== Boolean(next.sociosAtivos) ||
    JSON.stringify(prev.socios ?? []) !== JSON.stringify(next.socios ?? []);

  if (configChanged) {
    events.push({
      action: 'FINANCIAL_CONFIG_UPDATED',
      targetUsername: ledgerName || ledgerId || 'caderneta',
      details: {
        ...baseCtx,
        metaMensalLucroCents: next.metaMensalLucroCents ?? 0,
        sociosAtivos: Boolean(next.sociosAtivos),
        sociosCount: Array.isArray(next.socios) ? next.socios.filter((s) => s.ativo !== false).length : 0,
      },
    });
  }

  // Limite defensivo por requisição (evita floods se alguém importar um backup enorme via estado)
  return events.slice(0, 25);
}
