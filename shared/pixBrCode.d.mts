import type { PixConfig, TipoChavePix } from '../src/domain/types';

export function normalizePixText(value: string, maxLen: number, fallback?: string): string;
export function normalizePixTxid(txid?: string): string;
export function validateAndNormalizePixKey(
  rawKey: string,
  tipoChave: TipoChavePix,
): { ok: true; key: string } | { ok: false; error: string };
export function crc16ccitt(payload: string): string;
export function buildPixBrCode(params: {
  chave: string;
  tipoChave: TipoChavePix;
  nomeRecebedor: string;
  cidade: string;
  amountCents?: number;
  txid?: string;
  description?: string;
}):
  | {
      ok: true;
      brcode: string;
      normalizedKey: string;
      merchantName: string;
      merchantCity: string;
      txid: string;
    }
  | { ok: false; error: string };
export function sanitizePixConfig(
  raw: unknown,
): { ok: true; pixConfig: PixConfig | undefined } | { ok: false; error: string };
