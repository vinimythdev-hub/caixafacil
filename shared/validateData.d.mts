import type { CaixaFacilData, FullBackupV2 } from '../src/domain/types';

export function validateCaixaFacilData(
  raw: unknown,
): { ok: true; data: CaixaFacilData } | { ok: false; error: string };

export function validateFullBackupV2(
  raw: unknown,
): { ok: true; backup: FullBackupV2 } | { ok: false; error: string };
