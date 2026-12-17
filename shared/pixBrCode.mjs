const VALID_KEY_TYPES = new Set(['cpf', 'cnpj', 'email', 'telefone', 'aleatoria']);

function stripDiacritics(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function normalizePixText(value, maxLen, fallback = '') {
  const clean = stripDiacritics(value)
    .toUpperCase()
    .replace(/[^A-Z0-9 .,-/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .trim();
  return clean || fallback;
}

export function normalizePixTxid(txid) {
  const clean = stripDiacritics(txid)
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 25);
  return clean || '***';
}

function isValidCpfDigits(digits) {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(digits[i]) * (10 - i);
  }
  let d1 = (sum * 10) % 11;
  if (d1 === 10) d1 = 0;
  if (d1 !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(digits[i]) * (11 - i);
  }
  let d2 = (sum * 10) % 11;
  if (d2 === 10) d2 = 0;
  return d2 === Number(digits[10]);
}

function isValidCnpjDigits(digits) {
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  const calc = (len, weights) => {
    let sum = 0;
    for (let i = 0; i < len; i += 1) {
      sum += Number(digits[i]) * weights[i];
    }
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  const d1 = calc(12, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(13, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === Number(digits[12]) && d2 === Number(digits[13]);
}

export function validateAndNormalizePixKey(rawKey, tipoChave) {
  if (!VALID_KEY_TYPES.has(tipoChave)) {
    return { ok: false, error: 'Tipo de chave Pix inválido.' };
  }
  const trimmed = String(rawKey ?? '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Informe a chave Pix.' };
  }

  if (tipoChave === 'cpf') {
    const digits = trimmed.replace(/\D/g, '');
    if (!isValidCpfDigits(digits)) {
      return { ok: false, error: 'Chave Pix CPF inválida. Verifique os 11 dígitos.' };
    }
    return { ok: true, key: digits };
  }

  if (tipoChave === 'cnpj') {
    const digits = trimmed.replace(/\D/g, '');
    if (!isValidCnpjDigits(digits)) {
      return { ok: false, error: 'Chave Pix CNPJ inválida. Verifique os 14 dígitos.' };
    }
    return { ok: true, key: digits };
  }

  if (tipoChave === 'telefone') {
    const digits = trimmed.replace(/\D/g, '');
    let normalizedDigits = digits;
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
      normalizedDigits = digits;
    } else if (digits.length === 10 || digits.length === 11) {
      normalizedDigits = `55${digits}`;
    } else {
      return { ok: false, error: 'Chave Pix telefone inválida. Informe DDD + número com 10 ou 11 dígitos.' };
    }
    return { ok: true, key: `+${normalizedDigits}` };
  }

  if (tipoChave === 'email') {
    const email = trimmed.toLowerCase();
    if (email.length > 77 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: 'Chave Pix e-mail inválida.' };
    }
    return { ok: true, key: email };
  }

  const evp = trimmed.toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(evp)) {
    return { ok: false, error: 'Chave Pix aleatória (EVP) inválida. Use o formato UUID com 36 caracteres.' };
  }
  return { ok: true, key: evp };
}

export function crc16ccitt(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function formatTlv(id, value) {
  const str = String(value);
  const len = String(str.length).padStart(2, '0');
  return `${id}${len}${str}`;
}

export function buildPixBrCode({
  chave,
  tipoChave,
  nomeRecebedor,
  cidade,
  amountCents,
  txid = '***',
  description,
}) {
  const keyCheck = validateAndNormalizePixKey(chave, tipoChave);
  if (!keyCheck.ok) {
    return { ok: false, error: keyCheck.error };
  }

  const merchantName = normalizePixText(nomeRecebedor, 25, 'RECEBEDOR');
  const merchantCity = normalizePixText(cidade, 15, 'BRASILIA');
  const cleanTxid = normalizePixTxid(txid);

  let merchantAccount = formatTlv('00', 'br.gov.bcb.pix') + formatTlv('01', keyCheck.key);
  if (description) {
    const cleanDesc = normalizePixText(description, 25, '');
    const candidate = merchantAccount + (cleanDesc ? formatTlv('02', cleanDesc) : '');
    if (cleanDesc && candidate.length <= 99) {
      merchantAccount = candidate;
    }
  }

  const parts = [
    formatTlv('00', '01'),
    formatTlv('26', merchantAccount),
    formatTlv('52', '0000'),
    formatTlv('53', '986'),
  ];

  if (typeof amountCents === 'number' && Number.isFinite(amountCents) && amountCents > 0) {
    parts.push(formatTlv('54', (Math.round(amountCents) / 100).toFixed(2)));
  }

  parts.push(formatTlv('58', 'BR'));
  parts.push(formatTlv('59', merchantName));
  parts.push(formatTlv('60', merchantCity));
  parts.push(formatTlv('62', formatTlv('05', cleanTxid)));

  const body = `${parts.join('')}6304`;
  const crc = crc16ccitt(body);
  return {
    ok: true,
    brcode: `${body}${crc}`,
    normalizedKey: keyCheck.key,
    merchantName,
    merchantCity,
    txid: cleanTxid,
  };
}

export function sanitizePixConfig(raw) {
  if (raw === undefined || raw === null) {
    return { ok: true, pixConfig: undefined };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Configuração Pix inválida.' };
  }

  const enabled = Boolean(raw.enabled);
  const tipoChave = VALID_KEY_TYPES.has(raw.tipoChave) ? raw.tipoChave : 'cpf';
  const rawChave = typeof raw.chave === 'string' ? raw.chave.trim().slice(0, 100) : '';
  const rawNome = typeof raw.nomeRecebedor === 'string' ? raw.nomeRecebedor.trim().slice(0, 60) : '';
  const rawCidade = typeof raw.cidade === 'string' ? raw.cidade.trim().slice(0, 40) : '';
  const rawWhatsapp =
    typeof raw.whatsappConfirmacao === 'string'
      ? raw.whatsappConfirmacao.replace(/\D/g, '').slice(0, 15)
      : '';
  const exigirUltimos4Digitos = raw.exigirUltimos4Digitos !== false;

  if (!enabled && !rawChave && !rawNome && !rawCidade && !rawWhatsapp) {
    return { ok: true, pixConfig: undefined };
  }

  let normalizedChave = rawChave;
  if (enabled) {
    const keyCheck = validateAndNormalizePixKey(rawChave, tipoChave);
    if (!keyCheck.ok) {
      return { ok: false, error: keyCheck.error };
    }
    normalizedChave = keyCheck.key;
    if (!normalizePixText(rawNome, 25, '')) {
      return { ok: false, error: 'Informe o nome do recebedor para ativar o Pix.' };
    }
    if (!normalizePixText(rawCidade, 15, '')) {
      return { ok: false, error: 'Informe a cidade do recebedor para ativar o Pix.' };
    }
  } else if (rawChave) {
    const keyCheck = validateAndNormalizePixKey(rawChave, tipoChave);
    if (!keyCheck.ok) {
      return { ok: false, error: keyCheck.error };
    }
    normalizedChave = keyCheck.key;
  }

  return {
    ok: true,
    pixConfig: {
      enabled,
      tipoChave,
      chave: normalizedChave,
      nomeRecebedor: rawNome,
      cidade: rawCidade,
      ...(rawWhatsapp ? { whatsappConfirmacao: rawWhatsapp } : {}),
      exigirUltimos4Digitos,
    },
  };
}
