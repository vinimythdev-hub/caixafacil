import { isValidCpfDigits, stripCpfDigits } from './cpf.mjs';
import { sanitizePixConfig } from './pixBrCode.mjs';

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isFiniteNonNeg(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function normalizeReceiptCode(v) {
  if (typeof v !== 'string') return undefined;
  const cleaned = v.trim().replace(/\s+/g, '').toUpperCase().slice(0, 80);
  return cleaned.length > 0 ? cleaned : undefined;
}

const VALID_FORMAS_PAGAMENTO = new Set(['Dinheiro', 'Pix', 'Transferência', 'Outro']);

/**
 * Valida e normaliza o objeto completo de dados do CaixaFácil.
 * Usado tanto no cliente (importação de backup) quanto no servidor (PUT /api/state e setup).
 */
export function validateCaixaFacilData(raw) {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Estrutura de backup inválida.' };
  }
  if (!Array.isArray(raw.clientes) || !Array.isArray(raw.emprestimos)) {
    return { ok: false, error: 'Este arquivo não contém as listas de clientes e empréstimos do CaixaFácil.' };
  }

  const clientes = [];
  for (let i = 0; i < raw.clientes.length; i += 1) {
    const c = raw.clientes[i];
    if (!isPlainObject(c) || !isNonEmptyString(c.id) || !isNonEmptyString(c.nome)) {
      return { ok: false, error: `Cliente inválido na posição ${i + 1}.` };
    }
    if (typeof c.telefone !== 'string' || typeof c.criadoEm !== 'string') {
      return { ok: false, error: `Telefone ou data inválida no cliente "${c.nome}".` };
    }
    if (c.referencia !== undefined && typeof c.referencia !== 'string') {
      return { ok: false, error: `Referência inválida no cliente "${c.nome}".` };
    }
    if (c.observacoes !== undefined && typeof c.observacoes !== 'string') {
      return { ok: false, error: `Observação inválida no cliente "${c.nome}".` };
    }
    if (c.endereco !== undefined && typeof c.endereco !== 'string') {
      return { ok: false, error: `Endereço inválido no cliente "${c.nome}".` };
    }
    let cleanCpf;
    if (c.cpf !== undefined && String(c.cpf).trim() !== '') {
      const digits = stripCpfDigits(c.cpf);
      if (!isValidCpfDigits(digits)) {
        return { ok: false, error: `CPF inválido no cliente "${c.nome}".` };
      }
      cleanCpf = digits;
    }
    clientes.push({
      id: c.id.trim(),
      nome: c.nome.trim(),
      ...(cleanCpf ? { cpf: cleanCpf } : {}),
      ...(c.endereco && c.endereco.trim() ? { endereco: c.endereco.trim().slice(0, 200) } : {}),
      referencia: c.referencia ? c.referencia.trim() : undefined,
      telefone: c.telefone,
      observacoes: c.observacoes ? c.observacoes.trim() : undefined,
      criadoEm: c.criadoEm,
    });
  }

  const emprestimos = [];
  for (let i = 0; i < raw.emprestimos.length; i += 1) {
    const e = raw.emprestimos[i];
    if (
      !isPlainObject(e) ||
      !isNonEmptyString(e.id) ||
      !isNonEmptyString(e.clienteId) ||
      typeof e.diaVencimento !== 'number' ||
      !Number.isInteger(e.diaVencimento) ||
      e.diaVencimento < 1 ||
      e.diaVencimento > 31 ||
      !isFiniteNonNeg(e.valorEmprestado) ||
      !isFiniteNonNeg(e.juroMensalValor) ||
      !isFiniteNonNeg(e.taxaMensalPercent) ||
      !isNonEmptyString(e.dataInicio) ||
      (e.status !== 'ativo' && e.status !== 'quitado')
    ) {
      return { ok: false, error: `Contrato inválido na posição ${i + 1}.` };
    }
    if (e.modalidade !== undefined && e.modalidade !== 'juros_mensais' && e.modalidade !== 'divida_fixa') {
      return { ok: false, error: `Modalidade inválida no contrato ${e.id}.` };
    }
    if (e.valorOriginalDivida !== undefined && !isFiniteNonNeg(e.valorOriginalDivida)) {
      return { ok: false, error: `Valor original da dívida inválido no contrato ${e.id}.` };
    }
    if (
      e.dataVencimentoCombinada !== undefined &&
      (typeof e.dataVencimentoCombinada !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.dataVencimentoCombinada))
    ) {
      return { ok: false, error: `Prazo combinado inválido no contrato ${e.id}.` };
    }
    if (e.dataQuitacao !== undefined && typeof e.dataQuitacao !== 'string') {
      return { ok: false, error: `Data de quitação inválida no contrato ${e.id}.` };
    }
    if (e.observacoes !== undefined && typeof e.observacoes !== 'string') {
      return { ok: false, error: `Observação inválida no contrato ${e.id}.` };
    }
    if (e.multaAtrasoCents !== undefined && !isFiniteNonNeg(e.multaAtrasoCents)) {
      return { ok: false, error: `Multa de atraso inválida no contrato ${e.id}.` };
    }
    if (
      e.juroDiarioAtrasoPercent !== undefined &&
      (!isFiniteNonNeg(e.juroDiarioAtrasoPercent) || e.juroDiarioAtrasoPercent > 100)
    ) {
      return { ok: false, error: `Juro diário de atraso inválido no contrato ${e.id}.` };
    }
    if (e.contratoOrigemId !== undefined && typeof e.contratoOrigemId !== 'string') {
      return { ok: false, error: `Referência de contrato origem inválida em ${e.id}.` };
    }
    if (e.contratoDestinoId !== undefined && typeof e.contratoDestinoId !== 'string') {
      return { ok: false, error: `Referência de contrato destino inválida em ${e.id}.` };
    }
    if (!Array.isArray(e.pagamentosJuros) || !Array.isArray(e.movimentosCapital)) {
      return { ok: false, error: `Listas de pagamentos ou movimentos ausentes no contrato ${e.id}.` };
    }

    const pagamentosJuros = [];
    for (const p of e.pagamentosJuros) {
      if (
        !isPlainObject(p) ||
        !isNonEmptyString(p.id) ||
        !isNonEmptyString(p.competencia) ||
        !isFiniteNonNeg(p.valorPago) ||
        !isNonEmptyString(p.dataPagamento) ||
        !isNonEmptyString(p.formaPagamento)
      ) {
        return { ok: false, error: `Pagamento inválido no contrato ${e.id}.` };
      }
      if (p.observacao !== undefined && typeof p.observacao !== 'string') {
        return { ok: false, error: `Observação de pagamento inválida no contrato ${e.id}.` };
      }
      if (p.codigoComprovante !== undefined && typeof p.codigoComprovante !== 'string') {
        return { ok: false, error: `Código de comprovante inválido no contrato ${e.id}.` };
      }
      const codigoPg = normalizeReceiptCode(p.codigoComprovante);
      pagamentosJuros.push({
        id: p.id,
        competencia: p.competencia,
        valorPago: Math.round(p.valorPago),
        dataPagamento: p.dataPagamento,
        formaPagamento: p.formaPagamento,
        ...(codigoPg ? { codigoComprovante: codigoPg } : {}),
        observacao: p.observacao,
      });
    }

    const movimentosCapital = [];
    for (const m of e.movimentosCapital) {
      if (
        !isPlainObject(m) ||
        !isNonEmptyString(m.id) ||
        (m.tipo !== 'inicial' && m.tipo !== 'aporte' && m.tipo !== 'abatimento' && m.tipo !== 'quitacao') ||
        !isNonEmptyString(m.data) ||
        !isFiniteNonNeg(m.valorMovimento) ||
        !isFiniteNonNeg(m.capitalAntes) ||
        !isFiniteNonNeg(m.capitalDepois) ||
        !isFiniteNonNeg(m.juroMensalAntes) ||
        !isFiniteNonNeg(m.juroMensalDepois)
      ) {
        return { ok: false, error: `Movimentação inválida no contrato ${e.id}.` };
      }
      if (m.observacao !== undefined && typeof m.observacao !== 'string') {
        return { ok: false, error: `Observação de movimento inválida no contrato ${e.id}.` };
      }
      if (m.formaPagamento !== undefined && !VALID_FORMAS_PAGAMENTO.has(m.formaPagamento)) {
        return { ok: false, error: `Forma de pagamento inválida na movimentação do contrato ${e.id}.` };
      }
      if (m.codigoComprovante !== undefined && typeof m.codigoComprovante !== 'string') {
        return { ok: false, error: `Código de comprovante inválido na movimentação do contrato ${e.id}.` };
      }
      const codigoMov = normalizeReceiptCode(m.codigoComprovante);
      movimentosCapital.push({
        id: m.id,
        tipo: m.tipo,
        data: m.data,
        valorMovimento: Math.round(m.valorMovimento),
        capitalAntes: Math.round(m.capitalAntes),
        capitalDepois: Math.round(m.capitalDepois),
        juroMensalAntes: Math.round(m.juroMensalAntes),
        juroMensalDepois: Math.round(m.juroMensalDepois),
        ...(m.formaPagamento ? { formaPagamento: m.formaPagamento } : {}),
        ...(codigoMov ? { codigoComprovante: codigoMov } : {}),
        observacao: m.observacao,
      });
    }

    const isDividaFixa = e.modalidade === 'divida_fixa';
    const baseEmp = {
      id: e.id.trim(),
      clienteId: e.clienteId.trim(),
      diaVencimento: e.diaVencimento,
      valorEmprestado: Math.round(e.valorEmprestado),
      juroMensalValor: isDividaFixa ? 0 : Math.round(e.juroMensalValor),
      taxaMensalPercent: isDividaFixa ? 0 : e.taxaMensalPercent,
      dataInicio: e.dataInicio,
      dataQuitacao: e.dataQuitacao,
      status: e.status,
      observacoes: e.observacoes,
      pagamentosJuros,
      movimentosCapital,
    };
    if (e.modalidade !== undefined) {
      baseEmp.modalidade = e.modalidade;
    }
    if (e.valorOriginalDivida !== undefined) {
      baseEmp.valorOriginalDivida = Math.round(e.valorOriginalDivida);
    } else if (isDividaFixa) {
      const movInicial = movimentosCapital.find((m) => m.tipo === 'inicial');
      baseEmp.valorOriginalDivida = movInicial ? movInicial.valorMovimento : Math.round(e.valorEmprestado);
    }
    if (e.dataVencimentoCombinada !== undefined) {
      baseEmp.dataVencimentoCombinada = e.dataVencimentoCombinada;
    }
    if (e.multaAtrasoCents !== undefined && Math.round(e.multaAtrasoCents) > 0) {
      baseEmp.multaAtrasoCents = Math.round(e.multaAtrasoCents);
    }
    if (e.juroDiarioAtrasoPercent !== undefined && e.juroDiarioAtrasoPercent > 0) {
      baseEmp.juroDiarioAtrasoPercent = Number(e.juroDiarioAtrasoPercent.toFixed(3));
    }
    if (isNonEmptyString(e.contratoOrigemId)) {
      baseEmp.contratoOrigemId = e.contratoOrigemId.trim().slice(0, 80);
    }
    if (isNonEmptyString(e.contratoDestinoId)) {
      baseEmp.contratoDestinoId = e.contratoDestinoId.trim().slice(0, 80);
    }
    if (isNonEmptyString(e.termoCodigo)) {
      baseEmp.termoCodigo = e.termoCodigo.trim().slice(0, 60);
    }
    if (isNonEmptyString(e.termoEmitidoEm)) {
      baseEmp.termoEmitidoEm = e.termoEmitidoEm.trim().slice(0, 40);
    }
    if (isNonEmptyString(e.termoHashSha256) && /^[a-f0-9]{64}$/i.test(e.termoHashSha256.trim())) {
      baseEmp.termoHashSha256 = e.termoHashSha256.trim().toLowerCase();
    }
    emprestimos.push(baseEmp);
  }

  const VALID_CAIXA_CATS = new Set(['reforco_caixa', 'retirada_lucro', 'despesa', 'outro']);
  let movimentosCaixa;
  if (raw.movimentosCaixa !== undefined) {
    if (!Array.isArray(raw.movimentosCaixa)) {
      return { ok: false, error: 'Lista de lançamentos de caixa inválida.' };
    }
    movimentosCaixa = [];
    for (let i = 0; i < raw.movimentosCaixa.length; i += 1) {
      const m = raw.movimentosCaixa[i];
      if (
        !isPlainObject(m) ||
        !isNonEmptyString(m.id) ||
        (m.tipo !== 'entrada' && m.tipo !== 'saida') ||
        !VALID_CAIXA_CATS.has(m.categoria) ||
        typeof m.data !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(m.data) ||
        !isFiniteNonNeg(m.valorCents) ||
        Math.round(m.valorCents) <= 0 ||
        !isNonEmptyString(m.descricao)
      ) {
        return { ok: false, error: `Lançamento de caixa inválido na posição ${i + 1}.` };
      }
      if (m.socioId !== undefined && typeof m.socioId !== 'string') {
        return { ok: false, error: `Sócio inválido no lançamento de caixa ${i + 1}.` };
      }
      const cleanSocioId = typeof m.socioId === 'string' && m.socioId.trim() ? m.socioId.trim().slice(0, 80) : undefined;
      movimentosCaixa.push({
        id: m.id.trim().slice(0, 80),
        tipo: m.tipo,
        categoria: m.categoria,
        data: m.data,
        valorCents: Math.round(m.valorCents),
        descricao: m.descricao.trim().slice(0, 160),
        ...(cleanSocioId ? { socioId: cleanSocioId } : {}),
        criadoEm: typeof m.criadoEm === 'string' && m.criadoEm ? m.criadoEm : new Date().toISOString(),
      });
    }
  }

  if (raw.metaMensalLucroCents !== undefined && !isFiniteNonNeg(raw.metaMensalLucroCents)) {
    return { ok: false, error: 'Meta mensal de lucro inválida.' };
  }
  const metaMensalLucroCents =
    raw.metaMensalLucroCents !== undefined && Math.round(raw.metaMensalLucroCents) > 0
      ? Math.round(raw.metaMensalLucroCents)
      : undefined;

  if (raw.sociosAtivos !== undefined && typeof raw.sociosAtivos !== 'boolean') {
    return { ok: false, error: 'Configuração de sócios ativos inválida.' };
  }
  const sociosAtivos = raw.sociosAtivos === true;

  let socios;
  if (raw.socios !== undefined) {
    if (!Array.isArray(raw.socios) || raw.socios.length > 30) {
      return { ok: false, error: 'Lista de sócios inválida ou excede o limite de 30 registros.' };
    }
    socios = [];
    for (let i = 0; i < raw.socios.length; i += 1) {
      const s = raw.socios[i];
      if (
        !isPlainObject(s) ||
        !isNonEmptyString(s.id) ||
        !isNonEmptyString(s.nome) ||
        !isFiniteNonNeg(s.capitalAportadoCents)
      ) {
        return { ok: false, error: `Sócio inválido na posição ${i + 1}.` };
      }
      if (
        s.percentualLucroOverride !== undefined &&
        (!isFiniteNonNeg(s.percentualLucroOverride) || s.percentualLucroOverride > 100)
      ) {
        return { ok: false, error: `Percentual de lucro inválido para o sócio "${s.nome}".` };
      }
      if (s.ativo !== undefined && typeof s.ativo !== 'boolean') {
        return { ok: false, error: `Status inválido para o sócio "${s.nome}".` };
      }
      socios.push({
        id: s.id.trim().slice(0, 80),
        nome: s.nome.trim().slice(0, 80),
        capitalAportadoCents: Math.round(s.capitalAportadoCents),
        ...(s.percentualLucroOverride !== undefined
          ? { percentualLucroOverride: Number(s.percentualLucroOverride.toFixed(2)) }
          : {}),
        ativo: s.ativo !== false,
        criadoEm: typeof s.criadoEm === 'string' && s.criadoEm ? s.criadoEm : new Date().toISOString(),
      });
    }
  }

  const pixCheck = sanitizePixConfig(raw.pixConfig);
  if (!pixCheck.ok) {
    return { ok: false, error: pixCheck.error };
  }

  let credorConfig;
  if (raw.credorConfig !== undefined && raw.credorConfig !== null) {
    if (!isPlainObject(raw.credorConfig)) {
      return { ok: false, error: 'Dados do credor inválidos.' };
    }
    const nomeCompleto = typeof raw.credorConfig.nomeCompleto === 'string' ? raw.credorConfig.nomeCompleto.trim().slice(0, 120) : '';
    const cpfCnpj = typeof raw.credorConfig.cpfCnpj === 'string' ? raw.credorConfig.cpfCnpj.trim().slice(0, 24) : '';
    const cidadeUf = typeof raw.credorConfig.cidadeUf === 'string' ? raw.credorConfig.cidadeUf.trim().slice(0, 80) : '';
    const endereco = typeof raw.credorConfig.endereco === 'string' ? raw.credorConfig.endereco.trim().slice(0, 200) : '';
    if (nomeCompleto || cpfCnpj || cidadeUf || endereco) {
      credorConfig = {
        nomeCompleto,
        ...(cpfCnpj ? { cpfCnpj } : {}),
        ...(cidadeUf ? { cidadeUf } : {}),
        ...(endereco ? { endereco } : {}),
      };
    }
  }

  return {
    ok: true,
    data: {
      version: 1,
      reservaCaixaLivre: isFiniteNonNeg(raw.reservaCaixaLivre) ? Math.round(raw.reservaCaixaLivre) : 0,
      ultimoBackupEm: typeof raw.ultimoBackupEm === 'string' ? raw.ultimoBackupEm : undefined,
      whatsappTemplateLembrete:
        typeof raw.whatsappTemplateLembrete === 'string' && raw.whatsappTemplateLembrete.trim()
          ? raw.whatsappTemplateLembrete
          : 'Olá, [Nome]! Tudo bem? Passando para lembrar do vencimento do mês (dia [Dia]) no valor de [Juro]. Qualquer dúvida estou à disposição.',
      whatsappTemplateRecibo:
        typeof raw.whatsappTemplateRecibo === 'string' && raw.whatsappTemplateRecibo.trim()
          ? raw.whatsappTemplateRecibo
          : 'Olá, [Nome]! Confirmando o recebimento de [Juro] referente a [Mês/Ano]. Muito obrigado!',
      ...(pixCheck.pixConfig ? { pixConfig: pixCheck.pixConfig } : {}),
      ...(credorConfig ? { credorConfig } : {}),
      ...(metaMensalLucroCents ? { metaMensalLucroCents } : {}),
      ...(sociosAtivos ? { sociosAtivos: true } : {}),
      ...(socios && socios.length > 0 ? { socios } : {}),
      ...(movimentosCaixa && movimentosCaixa.length > 0 ? { movimentosCaixa } : {}),
      clientes,
      emprestimos,
    },
  };
}

/**
 * Valida backup completo multi-cadernetas (version: 2).
 */
export function validateFullBackupV2(raw) {
  if (!isPlainObject(raw) || raw.version !== 2 || !Array.isArray(raw.ledgers) || raw.ledgers.length === 0) {
    return { ok: false, error: 'Backup multi-cadernetas inválido (esperado version: 2 com lista de cadernetas).' };
  }

  const ledgers = [];
  const seenIds = new Set();
  for (let i = 0; i < raw.ledgers.length; i += 1) {
    const item = raw.ledgers[i];
    if (!isPlainObject(item) || !isNonEmptyString(item.id) || !isNonEmptyString(item.name)) {
      return { ok: false, error: `Caderneta inválida na posição ${i + 1}.` };
    }
    const cleanId = item.id.trim().slice(0, 64);
    if (seenIds.has(cleanId)) {
      return { ok: false, error: `Identificador de caderneta duplicado: ${cleanId}.` };
    }
    seenIds.add(cleanId);

    const checkData = validateCaixaFacilData(item.data);
    if (!checkData.ok) {
      return { ok: false, error: `Erro na caderneta "${item.name}": ${checkData.error}` };
    }

    ledgers.push({
      id: cleanId,
      name: item.name.trim().slice(0, 80),
      ownerUsername: isNonEmptyString(item.ownerUsername) ? item.ownerUsername.trim().toLowerCase() : null,
      archived: Boolean(item.archived),
      data: checkData.data,
    });
  }

  return {
    ok: true,
    backup: {
      version: 2,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
      ledgers,
    },
  };
}
