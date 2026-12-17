export function formatBRL(cents: number, hidden?: boolean): string;
export function formatBRLPlain(cents: number): string;
export function formatDateBR(isoDate: string): string;
export function formatDateTimeBR(iso: string | null | undefined, fallback?: string): string;
export function formatCompetenciaLabel(competencia: string): string;
export function diffDaysISO(fromISO: string, toISO: string): number;
export function getBrazilTodayISO(now?: Date): string;
export function escapeHtml(str: unknown): string;
export function escapeJsonForScript(obj: unknown): string;
