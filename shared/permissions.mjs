export const USER_ROLES = ['admin', 'manager', 'user', 'viewer'];
export const USER_STATUSES = ['active', 'suspended'];

export const PERMISSION_KEYS = [
  'viewTotals',
  'createLoan',
  'receiveInterest',
  'reverseInterest',
  'editCapital',
  'deleteRecords',
  'printSheets',
  'editWhatsappConfig',
  'manageBackups',
];

export const ROLE_METADATA = {
  admin: {
    label: 'Administrador',
    shortLabel: 'Admin',
    description: 'Controle total do sistema, usuários, níveis de acesso, backups e limpeza.',
  },
  manager: {
    label: 'Gerente',
    shortLabel: 'Gerente',
    description: 'Opera todo o caixa diário, ajustes de capital, impressão e backups (sem gerir usuários).',
  },
  user: {
    label: 'Operador',
    shortLabel: 'Operador',
    description: 'Operação diária: agenda, empréstimos, recebimentos, ajustes e impressão.',
  },
  viewer: {
    label: 'Cobrador / Consulta',
    shortLabel: 'Consulta',
    description: 'Acesso somente leitura para conferência, WhatsApp e impressão de folha de cobrança.',
  },
};

export const PERMISSION_METADATA = [
  {
    key: 'viewTotals',
    group: 'finance',
    label: 'Ver totalizadores e valores em carteira',
    description: 'Se desmarcado, oculta os totais e valores emprestados na tela e na impressão.',
  },
  {
    key: 'createLoan',
    group: 'finance',
    label: 'Cadastrar novos empréstimos e clientes',
    description: 'Libera o botão + Novo Empréstimo e inclusão de novos clientes.',
  },
  {
    key: 'receiveInterest',
    group: 'finance',
    label: 'Dar baixa em "Receber Juro"',
    description: 'Permite marcar pagamentos mensais de juros como recebidos.',
  },
  {
    key: 'reverseInterest',
    group: 'finance',
    label: 'Estornar pagamentos de juros',
    description: 'Permite desfazer uma baixa de juro já registrada no mês.',
  },
  {
    key: 'editCapital',
    group: 'finance',
    label: 'Alterar capital, abater, editar e quitar',
    description: 'Permite fazer aportes, abatimentos, edição de contrato e quitação.',
  },
  {
    key: 'deleteRecords',
    group: 'finance',
    label: 'Excluir contratos individuais',
    description: 'Permite remover um contrato na tela de detalhes.',
  },
  {
    key: 'printSheets',
    group: 'tools',
    label: 'Acessar e imprimir folhas A4',
    description: 'Libera a aba Imprimir Folha e o botão Imprimir no cabeçalho.',
  },
  {
    key: 'editWhatsappConfig',
    group: 'tools',
    label: 'Editar mensagens do WhatsApp e Caixa Livre',
    description: 'Permite alterar os textos padrão de cobrança/recibo e saldo em caixa.',
  },
  {
    key: 'manageBackups',
    group: 'tools',
    label: 'Exportar JSON/CSV e restaurar backup',
    description: 'Permite baixar planilhas, salvar e restaurar arquivos de backup.',
  },
];

export const ROLE_PERMISSION_PRESETS = {
  admin: {
    viewTotals: true,
    createLoan: true,
    receiveInterest: true,
    reverseInterest: true,
    editCapital: true,
    deleteRecords: true,
    printSheets: true,
    editWhatsappConfig: true,
    manageBackups: true,
  },
  manager: {
    viewTotals: true,
    createLoan: true,
    receiveInterest: true,
    reverseInterest: true,
    editCapital: true,
    deleteRecords: true,
    printSheets: true,
    editWhatsappConfig: true,
    manageBackups: true,
  },
  user: {
    viewTotals: true,
    createLoan: true,
    receiveInterest: true,
    reverseInterest: true,
    editCapital: true,
    deleteRecords: false,
    printSheets: true,
    editWhatsappConfig: false,
    manageBackups: false,
  },
  viewer: {
    viewTotals: true,
    createLoan: false,
    receiveInterest: false,
    reverseInterest: false,
    editCapital: false,
    deleteRecords: false,
    printSheets: true,
    editWhatsappConfig: false,
    manageBackups: false,
  },
};

export function isValidRole(role) {
  return typeof role === 'string' && USER_ROLES.includes(role);
}

export function isValidUserStatus(status) {
  return typeof status === 'string' && USER_STATUSES.includes(status);
}

export function sanitizeCustomPermissions(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const clean = {};
  let hasAny = false;
  for (const key of PERMISSION_KEYS) {
    if (typeof raw[key] === 'boolean') {
      clean[key] = raw[key];
      hasAny = true;
    }
  }
  return hasAny ? clean : null;
}

export function resolveEffectivePermissions(role, customPermissions) {
  const safeRole = isValidRole(role) ? role : 'user';
  const preset = ROLE_PERMISSION_PRESETS[safeRole];
  if (safeRole === 'admin') {
    return { ...ROLE_PERMISSION_PRESETS.admin };
  }
  const sanitized = sanitizeCustomPermissions(customPermissions);
  if (!sanitized) {
    return { ...preset };
  }
  const resolved = { ...preset };
  for (const key of PERMISSION_KEYS) {
    if (typeof sanitized[key] === 'boolean') {
      resolved[key] = sanitized[key];
    }
  }
  return resolved;
}

export function countEnabledPermissions(permissions) {
  return PERMISSION_KEYS.reduce((total, key) => total + (permissions?.[key] ? 1 : 0), 0);
}

function stableJson(v) {
  return JSON.stringify(v ?? null);
}

/**
 * Valida no servidor se a alteração de estado (PUT /api/state) respeita as permissões do usuário.
 */
export function validateStateMutationByPermissions(prevData, nextData, role, permissions) {
  if (role === 'admin') {
    return { ok: true };
  }

  const effective = resolveEffectivePermissions(role, permissions);
  const prev = prevData && typeof prevData === 'object' ? prevData : {};
  const next = nextData && typeof nextData === 'object' ? nextData : {};

  if ((prev.ultimoBackupEm ?? null) !== (next.ultimoBackupEm ?? null) && !effective.manageBackups) {
    return { ok: false, error: 'Seu nível de acesso não permite registrar ou gerenciar backups.' };
  }

  const configChanged =
    (prev.reservaCaixaLivre ?? 0) !== (next.reservaCaixaLivre ?? 0) ||
    (prev.metaMensalLucroCents ?? 0) !== (next.metaMensalLucroCents ?? 0) ||
    Boolean(prev.sociosAtivos) !== Boolean(next.sociosAtivos) ||
    stableJson(prev.socios ?? []) !== stableJson(next.socios ?? []) ||
    (prev.whatsappTemplateLembrete ?? '') !== (next.whatsappTemplateLembrete ?? '') ||
    (prev.whatsappTemplateRecibo ?? '') !== (next.whatsappTemplateRecibo ?? '') ||
    stableJson(prev.pixConfig ?? null) !== stableJson(next.pixConfig ?? null) ||
    stableJson(prev.credorConfig ?? null) !== stableJson(next.credorConfig ?? null);

  if (configChanged && !effective.editWhatsappConfig) {
    return {
      ok: false,
      error: 'Seu nível de acesso não permite alterar configurações da caderneta, metas, sócios ou WhatsApp/Pix.',
    };
  }

  if (stableJson(prev.movimentosCaixa ?? []) !== stableJson(next.movimentosCaixa ?? []) && !effective.editCapital) {
    return { ok: false, error: 'Seu nível de acesso não permite lançar ou excluir movimentações manuais de caixa.' };
  }

  const prevClientes = Array.isArray(prev.clientes) ? prev.clientes : [];
  const nextClientes = Array.isArray(next.clientes) ? next.clientes : [];
  const prevClienteMap = new Map(prevClientes.map((c) => [c.id, c]));
  const nextClienteMap = new Map(nextClientes.map((c) => [c.id, c]));

  const prevEmps = Array.isArray(prev.emprestimos) ? prev.emprestimos : [];
  const nextEmps = Array.isArray(next.emprestimos) ? next.emprestimos : [];
  const prevEmpMap = new Map(prevEmps.map((e) => [e.id, e]));
  const nextEmpMap = new Map(nextEmps.map((e) => [e.id, e]));

  let addedLoansCount = 0;

  for (const prevC of prevClientes) {
    if (!nextClienteMap.has(prevC.id) && !effective.deleteRecords) {
      return { ok: false, error: 'Seu nível de acesso não permite excluir clientes.' };
    }
  }

  for (const nextE of nextEmps) {
    if (!prevEmpMap.has(nextE.id)) {
      addedLoansCount += 1;
      if (!effective.createLoan) {
        return { ok: false, error: 'Seu nível de acesso não permite cadastrar novos empréstimos.' };
      }
    }
  }

  for (const prevE of prevEmps) {
    if (!nextEmpMap.has(prevE.id) && !effective.deleteRecords) {
      return { ok: false, error: 'Seu nível de acesso não permite excluir contratos.' };
    }
  }

  for (const nextC of nextClientes) {
    const prevC = prevClienteMap.get(nextC.id);
    if (!prevC) {
      if (!effective.createLoan) {
        return { ok: false, error: 'Seu nível de acesso não permite cadastrar novos clientes.' };
      }
    } else if (stableJson(prevC) !== stableJson(nextC)) {
      const allowedViaNewLoan = addedLoansCount > 0 && effective.createLoan;
      if (!effective.editCapital && !allowedViaNewLoan) {
        return { ok: false, error: 'Seu nível de acesso não permite editar dados de clientes.' };
      }
    }
  }

  for (const nextE of nextEmps) {
    const prevE = prevEmpMap.get(nextE.id);
    if (!prevE) continue;

    const prevPagamentos = new Map((prevE.pagamentosJuros ?? []).map((p) => [p.id, p]));
    const nextPagamentos = new Map((nextE.pagamentosJuros ?? []).map((p) => [p.id, p]));

    for (const [pgId, nextPg] of nextPagamentos) {
      const prevPg = prevPagamentos.get(pgId);
      if ((!prevPg || stableJson(prevPg) !== stableJson(nextPg)) && !effective.receiveInterest) {
        return { ok: false, error: 'Seu nível de acesso não permite registrar pagamento de juros.' };
      }
    }

    for (const pgId of prevPagamentos.keys()) {
      if (!nextPagamentos.has(pgId) && !effective.reverseInterest) {
        return { ok: false, error: 'Seu nível de acesso não permite estornar pagamentos de juros.' };
      }
    }

    const prevTerms = {
      clienteId: prevE.clienteId,
      modalidade: prevE.modalidade ?? 'juros_mensais',
      diaVencimento: prevE.diaVencimento,
      valorEmprestado: prevE.valorEmprestado,
      valorOriginalDivida: prevE.valorOriginalDivida ?? null,
      juroMensalValor: prevE.juroMensalValor,
      taxaMensalPercent: prevE.taxaMensalPercent,
      dataInicio: prevE.dataInicio,
      dataVencimentoCombinada: prevE.dataVencimentoCombinada ?? null,
      dataQuitacao: prevE.dataQuitacao ?? null,
      multaAtrasoCents: prevE.multaAtrasoCents ?? 0,
      juroDiarioAtrasoPercent: prevE.juroDiarioAtrasoPercent ?? 0,
      contratoOrigemId: prevE.contratoOrigemId ?? null,
      contratoDestinoId: prevE.contratoDestinoId ?? null,
      status: prevE.status,
      observacoes: prevE.observacoes ?? null,
      movimentosCapital: prevE.movimentosCapital ?? [],
    };
    const nextTerms = {
      clienteId: nextE.clienteId,
      modalidade: nextE.modalidade ?? 'juros_mensais',
      diaVencimento: nextE.diaVencimento,
      valorEmprestado: nextE.valorEmprestado,
      valorOriginalDivida: nextE.valorOriginalDivida ?? null,
      juroMensalValor: nextE.juroMensalValor,
      taxaMensalPercent: nextE.taxaMensalPercent,
      dataInicio: nextE.dataInicio,
      dataVencimentoCombinada: nextE.dataVencimentoCombinada ?? null,
      dataQuitacao: nextE.dataQuitacao ?? null,
      multaAtrasoCents: nextE.multaAtrasoCents ?? 0,
      juroDiarioAtrasoPercent: nextE.juroDiarioAtrasoPercent ?? 0,
      contratoOrigemId: nextE.contratoOrigemId ?? null,
      contratoDestinoId: nextE.contratoDestinoId ?? null,
      status: nextE.status,
      observacoes: nextE.observacoes ?? null,
      movimentosCapital: nextE.movimentosCapital ?? [],
    };

    if (stableJson(prevTerms) !== stableJson(nextTerms)) {
      let permittedAsFixedDebtPayoff = false;
      if (
        prevTerms.modalidade === 'divida_fixa' &&
        nextTerms.modalidade === 'divida_fixa' &&
        prevTerms.clienteId === nextTerms.clienteId &&
        prevTerms.diaVencimento === nextTerms.diaVencimento &&
        prevTerms.valorOriginalDivida === nextTerms.valorOriginalDivida &&
        prevTerms.juroMensalValor === 0 &&
        nextTerms.juroMensalValor === 0 &&
        prevTerms.taxaMensalPercent === 0 &&
        nextTerms.taxaMensalPercent === 0 &&
        prevTerms.dataInicio === nextTerms.dataInicio &&
        prevTerms.dataVencimentoCombinada === nextTerms.dataVencimentoCombinada &&
        prevTerms.observacoes === nextTerms.observacoes
      ) {
        const prevMovs = prevTerms.movimentosCapital;
        const nextMovs = nextTerms.movimentosCapital;
        if (nextMovs.length === prevMovs.length + 1 && stableJson(nextMovs.slice(0, -1)) === stableJson(prevMovs)) {
          const added = nextMovs[nextMovs.length - 1];
          const validType = added?.tipo === 'abatimento' || added?.tipo === 'quitacao';
          const expectedAfter = Math.max(0, (prevE.valorEmprestado ?? 0) - (added?.valorMovimento ?? 0));
          const expectedStatus = expectedAfter === 0 ? 'quitado' : 'ativo';
          if (
            validType &&
            added.valorMovimento > 0 &&
            added.capitalAntes === prevE.valorEmprestado &&
            added.capitalDepois === expectedAfter &&
            nextE.valorEmprestado === expectedAfter &&
            nextE.status === expectedStatus &&
            effective.receiveInterest
          ) {
            permittedAsFixedDebtPayoff = true;
          }
        } else if (
          prevMovs.length > 1 &&
          nextMovs.length === prevMovs.length - 1 &&
          stableJson(prevMovs.slice(0, -1)) === stableJson(nextMovs)
        ) {
          const removed = prevMovs[prevMovs.length - 1];
          if (
            (removed?.tipo === 'abatimento' || removed?.tipo === 'quitacao') &&
            nextE.valorEmprestado === removed.capitalAntes &&
            nextE.status === 'ativo' &&
            effective.reverseInterest
          ) {
            permittedAsFixedDebtPayoff = true;
          }
        }
      }

      if (!permittedAsFixedDebtPayoff && !effective.editCapital) {
        return { ok: false, error: 'Seu nível de acesso não permite alterar capital, prazos ou quitar contratos.' };
      }
    }
  }

  return { ok: true };
}
