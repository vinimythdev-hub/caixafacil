import { describe, expect, it } from 'vitest';
import {
  buildPixBrCode,
  crc16ccitt,
  normalizePixText,
  sanitizePixConfig,
  validateAndNormalizePixKey,
} from '../../shared/pixBrCode.mjs';
import { resolveEffectivePermissions, validateStateMutationByPermissions } from '../../shared/permissions.mjs';
import { validateCaixaFacilData } from '../../shared/validateData.mjs';

describe('Pix EMV BR Code & validação de configuração', () => {
  it('calcula CRC16-CCITT padrão (vetor clássico 123456789 -> 29B1)', () => {
    expect(crc16ccitt('123456789')).toBe('29B1');
  });

  it('valida e normaliza todos os tipos de chave Pix', () => {
    expect(validateAndNormalizePixKey('529.982.247-25', 'cpf')).toEqual({ ok: true, key: '52998224725' });
    expect(validateAndNormalizePixKey('111.111.111-11', 'cpf').ok).toBe(false);
    expect(validateAndNormalizePixKey('123.456.789-00', 'cpf').ok).toBe(false);

    expect(validateAndNormalizePixKey('11.222.333/0001-81', 'cnpj')).toEqual({ ok: true, key: '11222333000181' });
    expect(validateAndNormalizePixKey('11.222.333/0001-99', 'cnpj').ok).toBe(false);

    expect(validateAndNormalizePixKey('(11) 99999-8888', 'telefone')).toEqual({ ok: true, key: '+5511999998888' });
    expect(validateAndNormalizePixKey('999', 'telefone').ok).toBe(false);

    expect(validateAndNormalizePixKey('  Raimundo@Exemplo.com ', 'email')).toEqual({
      ok: true,
      key: 'raimundo@exemplo.com',
    });
    expect(validateAndNormalizePixKey('invalido', 'email').ok).toBe(false);

    expect(validateAndNormalizePixKey('123E4567-E89B-12D3-A456-426614174000', 'aleatoria')).toEqual({
      ok: true,
      key: '123e4567-e89b-12d3-a456-426614174000',
    });
    expect(validateAndNormalizePixKey('nao-uuid', 'aleatoria').ok).toBe(false);
  });

  it('monta BR Code EMV válido com normalização de acentos, valor e CRC final verificável', () => {
    expect(normalizePixText('João da Silva Gonçalves Júnior', 25)).toBe('JOAO DA SILVA GONCALVES J');

    const res = buildPixBrCode({
      tipoChave: 'telefone',
      chave: '11999998888',
      nomeRecebedor: 'Raimundo José da Silva',
      cidade: 'São Paulo',
      amountCents: 140000,
      txid: 'CF-EMP01-202612',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.brcode).toContain('0014br.gov.bcb.pix');
    expect(res.brcode).toContain('+5511999998888');
    expect(res.brcode).toContain('54071400.00');
    expect(res.brcode).toContain('5802BR');
    expect(res.brcode).toContain('5922RAIMUNDO JOSE DA SILVA');
    expect(res.brcode).toContain('6009SAO PAULO');
    expect(res.brcode).toContain('CFEMP01202612');

    const bodyForCrc = res.brcode.slice(0, -4);
    const crc = res.brcode.slice(-4);
    expect(crc).toBe(crc16ccitt(bodyForCrc));
  });

  it('exige campos completos ao ativar pixConfig e respeita permissão editWhatsappConfig', () => {
    expect(sanitizePixConfig({ enabled: true, tipoChave: 'cpf', chave: '52998224725', nomeRecebedor: '', cidade: 'SP' }).ok).toBe(false);

    const baseData = validateCaixaFacilData({
      version: 1,
      clientes: [],
      emprestimos: [],
    });
    expect(baseData.ok).toBe(true);
    if (!baseData.ok) return;

    const nextData = validateCaixaFacilData({
      ...baseData.data,
      pixConfig: {
        enabled: true,
        tipoChave: 'cpf',
        chave: '529.982.247-25',
        nomeRecebedor: 'Raimundo Silva',
        cidade: 'Sao Paulo',
        whatsappConfirmacao: '11999998888',
        exigirUltimos4Digitos: true,
      },
    });
    expect(nextData.ok).toBe(true);
    if (!nextData.ok) return;
    expect(nextData.data.pixConfig?.chave).toBe('52998224725');

    // Viewer não pode alterar pixConfig; usuário com editWhatsappConfig pode
    expect(validateStateMutationByPermissions(baseData.data, nextData.data, 'viewer').ok).toBe(false);
    const perms = resolveEffectivePermissions('viewer', { editWhatsappConfig: true });
    expect(validateStateMutationByPermissions(baseData.data, nextData.data, 'viewer', perms).ok).toBe(true);
  });
});
