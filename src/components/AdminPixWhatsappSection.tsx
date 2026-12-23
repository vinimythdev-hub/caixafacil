import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { BookOpen, FileSignature, MessageSquare, QrCode, Smartphone } from 'lucide-react';
import { buildPixBrCode, normalizePixText, sanitizePixConfig } from '../../shared/pixBrCode.mjs';
import type { LedgerItem } from '../domain/api';
import { interpolarMensagemWhatsApp } from '../domain/finance';
import { formatBRL, formatBRLPlain, formatCompetenciaLabel, parseBRLToCents } from '../domain/format';
import type { CaixaFacilData, TipoChavePix } from '../domain/types';

interface AdminPixWhatsappSectionProps {
  data: CaixaFacilData;
  ledgerName?: string;
  activeLedgerId?: string | null;
  ledgers?: LedgerItem[];
  layout?: 'split' | 'compact';
  onSelectLedger?: (ledgerId: string) => Promise<void> | void;
  onUpdateConfig: (partial: Partial<CaixaFacilData>) => void;
}

const TOKEN_PILLS = ['[Nome]', '[Dia]', '[Juro]', '[Mês/Ano]'] as const;

export function AdminPixWhatsappSection({
  data,
  ledgerName,
  activeLedgerId = null,
  ledgers = [],
  layout = 'compact',
  onSelectLedger,
  onUpdateConfig,
}: AdminPixWhatsappSectionProps) {
  const [reservaInput, setReservaInput] = useState(formatBRLPlain(data.reservaCaixaLivre));
  const [tplLembrete, setTplLembrete] = useState(data.whatsappTemplateLembrete);
  const [tplRecibo, setTplRecibo] = useState(data.whatsappTemplateRecibo);
  const [salvoMsg, setSalvoMsg] = useState('');

  const [pixEnabled, setPixEnabled] = useState(Boolean(data.pixConfig?.enabled));
  const [pixTipoChave, setPixTipoChave] = useState<TipoChavePix>(data.pixConfig?.tipoChave ?? 'cpf');
  const [pixChave, setPixChave] = useState(data.pixConfig?.chave ?? '');
  const [pixNomeRecebedor, setPixNomeRecebedor] = useState(data.pixConfig?.nomeRecebedor ?? '');
  const [pixCidade, setPixCidade] = useState(data.pixConfig?.cidade ?? '');
  const [pixWhatsapp, setPixWhatsapp] = useState(data.pixConfig?.whatsappConfirmacao ?? '');
  const [pixExigirLast4, setPixExigirLast4] = useState(data.pixConfig?.exigirUltimos4Digitos !== false);
  const [pixErro, setPixErro] = useState('');
  const [pixSalvoMsg, setPixSalvoMsg] = useState('');
  const [pixTestPreview, setPixTestPreview] = useState<{ qrDataUrl: string; brcode: string } | null>(null);

  const [credorNome, setCredorNome] = useState(data.credorConfig?.nomeCompleto ?? '');
  const [credorDoc, setCredorDoc] = useState(data.credorConfig?.cpfCnpj ?? '');
  const [credorCidade, setCredorCidade] = useState(data.credorConfig?.cidadeUf ?? '');
  const [credorEnd, setCredorEnd] = useState(data.credorConfig?.endereco ?? '');
  const [credorSalvoMsg, setCredorSalvoMsg] = useState('');

  useEffect(() => {
    setReservaInput(formatBRLPlain(data.reservaCaixaLivre));
    setTplLembrete(data.whatsappTemplateLembrete);
    setTplRecibo(data.whatsappTemplateRecibo);
    setPixEnabled(Boolean(data.pixConfig?.enabled));
    setPixTipoChave(data.pixConfig?.tipoChave ?? 'cpf');
    setPixChave(data.pixConfig?.chave ?? '');
    setPixNomeRecebedor(data.pixConfig?.nomeRecebedor ?? '');
    setPixCidade(data.pixConfig?.cidade ?? '');
    setPixWhatsapp(data.pixConfig?.whatsappConfirmacao ?? '');
    setPixExigirLast4(data.pixConfig?.exigirUltimos4Digitos !== false);
    setPixErro('');
    setPixSalvoMsg('');
    setPixTestPreview(null);
    setCredorNome(data.credorConfig?.nomeCompleto ?? '');
    setCredorDoc(data.credorConfig?.cpfCnpj ?? '');
    setCredorCidade(data.credorConfig?.cidadeUf ?? '');
    setCredorEnd(data.credorConfig?.endereco ?? '');
    setCredorSalvoMsg('');
  }, [
    activeLedgerId,
    data.reservaCaixaLivre,
    data.whatsappTemplateLembrete,
    data.whatsappTemplateRecibo,
    data.pixConfig,
    data.credorConfig,
  ]);

  const handleSaveCredor = (e: React.FormEvent) => {
    e.preventDefault();
    const nome = credorNome.trim();
    const cpfCnpj = credorDoc.trim();
    const cidadeUf = credorCidade.trim();
    const endereco = credorEnd.trim();
    onUpdateConfig({
      credorConfig:
        nome || cpfCnpj || cidadeUf || endereco
          ? {
              nomeCompleto: nome,
              ...(cpfCnpj ? { cpfCnpj } : {}),
              ...(cidadeUf ? { cidadeUf } : {}),
              ...(endereco ? { endereco } : {}),
            }
          : undefined,
    });
    setCredorSalvoMsg('Dados do credor salvos.');
    setTimeout(() => setCredorSalvoMsg(''), 2400);
  };

  const handleSavePrefs = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateConfig({
      reservaCaixaLivre: parseBRLToCents(reservaInput),
      whatsappTemplateLembrete: tplLembrete.trim() || data.whatsappTemplateLembrete,
      whatsappTemplateRecibo: tplRecibo.trim() || data.whatsappTemplateRecibo,
    });
    setSalvoMsg('Preferências salvas.');
    setTimeout(() => setSalvoMsg(''), 2400);
  };

  const handleSavePix = (e: React.FormEvent) => {
    e.preventDefault();
    setPixErro('');
    const check = sanitizePixConfig({
      enabled: pixEnabled,
      tipoChave: pixTipoChave,
      chave: pixChave,
      nomeRecebedor: pixNomeRecebedor,
      cidade: pixCidade,
      whatsappConfirmacao: pixWhatsapp,
      exigirUltimos4Digitos: pixExigirLast4,
    });
    if (!check.ok) {
      setPixErro(check.error);
      return;
    }
    if (check.pixConfig) {
      setPixChave(check.pixConfig.chave);
    }
    onUpdateConfig({ pixConfig: check.pixConfig });
    setPixSalvoMsg('Configuração Pix salva.');
    setTimeout(() => setPixSalvoMsg(''), 2400);
  };

  const handleTestPixQr = async () => {
    setPixErro('');
    const res = buildPixBrCode({
      chave: pixChave,
      tipoChave: pixTipoChave,
      nomeRecebedor: pixNomeRecebedor,
      cidade: pixCidade,
      amountCents: 1000,
      txid: 'CFTESTE10',
    });
    if (!res.ok) {
      setPixErro(res.error);
      setPixTestPreview(null);
      return;
    }
    try {
      const qrDataUrl = await QRCode.toDataURL(res.brcode, {
        width: 220,
        margin: 2,
        color: { dark: '#04383f', light: '#ffffff' },
      });
      setPixTestPreview({ qrDataUrl, brcode: res.brcode });
    } catch {
      setPixErro('Não foi possível gerar a prévia do QR Code Pix.');
    }
  };

  const appendTokenToReminder = (token: string) => {
    setTplLembrete((prev) => (prev.endsWith(' ') || !prev ? `${prev}${token}` : `${prev} ${token}`));
  };

  const sampleCompLabel = formatCompetenciaLabel(new Date().toISOString().slice(0, 7));
  const previewWhatsappText = interpolarMensagemWhatsApp(tplLembrete, {
    nome: 'Luciana Silva',
    dia: 16,
    juroFormatado: formatBRL(140000, false),
    competenciaLabel: sampleCompLabel,
  });

  const isSplit = layout === 'split';
  const activeLedgersList = ledgers.filter((l) => !l.archived);

  return (
    <div className={isSplit ? 'space-y-5' : 'space-y-6'}>
      {isSplit && ledgerName && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3"
          style={{ borderColor: 'var(--p-border-strong)' }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-action)' }}
            >
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                Configurações aplicadas à caderneta:
              </p>
              <p className="text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                {ledgerName}
              </p>
            </div>
          </div>

          {onSelectLedger && activeLedgersList.length > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="admin-pix-ledger-select" className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                Trocar caderneta:
              </label>
              <select
                id="admin-pix-ledger-select"
                value={activeLedgerId ?? ''}
                onChange={(e) => {
                  if (e.target.value) void onSelectLedger(e.target.value);
                }}
                className="min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                {activeLedgersList.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <div className={isSplit ? 'grid grid-cols-1 gap-5 lg:grid-cols-12' : 'space-y-6'}>
        <div className={isSplit ? 'space-y-5 lg:col-span-7' : 'space-y-6'}>
          {/* Recebimento via Pix e Portal do Cliente */}
          <form onSubmit={handleSavePix} className="space-y-4 rounded-xl border bg-white p-4 sm:p-5" style={{ borderColor: 'var(--p-border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                <QrCode className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                Recebimento via Pix e Portal do Cliente
              </h3>
              {pixSalvoMsg && (
                <span className="text-xs font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                  {pixSalvoMsg}
                </span>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              <input
                type="checkbox"
                checked={pixEnabled}
                onChange={(e) => setPixEnabled(e.target.checked)}
                className="h-4 w-4 rounded accent-[#06525c]"
              />
              <span>Ativar botão "Pagar com Pix" no Portal do Cliente (0% de taxa)</span>
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="cfg-pix-tipo" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Tipo da Chave Pix
                </label>
                <select
                  id="cfg-pix-tipo"
                  value={pixTipoChave}
                  onChange={(e) => setPixTipoChave(e.target.value as TipoChavePix)}
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                >
                  <option value="cpf">CPF</option>
                  <option value="cnpj">CNPJ</option>
                  <option value="telefone">Telefone / Celular</option>
                  <option value="email">E-mail</option>
                  <option value="aleatoria">Chave Aleatória (EVP)</option>
                </select>
              </div>

              <div>
                <label htmlFor="cfg-pix-chave" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Chave Pix
                </label>
                <input
                  id="cfg-pix-chave"
                  type="text"
                  value={pixChave}
                  onChange={(e) => setPixChave(e.target.value)}
                  placeholder={
                    pixTipoChave === 'telefone'
                      ? '(11) 99999-8888'
                      : pixTipoChave === 'email'
                        ? 'nome@email.com'
                        : 'Informe a chave exata'
                  }
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="cfg-pix-nome" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Nome do Recebedor (sem acentos no Pix)
                </label>
                <input
                  id="cfg-pix-nome"
                  type="text"
                  value={pixNomeRecebedor}
                  onChange={(e) => setPixNomeRecebedor(e.target.value)}
                  placeholder="Ex: Raimundo Silva"
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
                {pixNomeRecebedor.trim() && (
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--p-muted)' }}>
                    No QR Code: <strong>{normalizePixText(pixNomeRecebedor, 25, '')}</strong>
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="cfg-pix-cidade" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Cidade do Recebedor
                </label>
                <input
                  id="cfg-pix-cidade"
                  type="text"
                  value={pixCidade}
                  onChange={(e) => setPixCidade(e.target.value)}
                  placeholder="Ex: Sao Paulo"
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
                {pixCidade.trim() && (
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--p-muted)' }}>
                    No QR Code: <strong>{normalizePixText(pixCidade, 15, '')}</strong>
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="cfg-pix-wa" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                WhatsApp para receber aviso "Já paguei" (Opcional)
              </label>
              <input
                id="cfg-pix-wa"
                type="tel"
                value={pixWhatsapp}
                onChange={(e) => setPixWhatsapp(e.target.value)}
                placeholder="Ex: 11999998888 (DDD + número)"
                className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs" style={{ color: 'var(--p-ink-strong)' }}>
              <input
                type="checkbox"
                checked={pixExigirLast4}
                onChange={(e) => setPixExigirLast4(e.target.checked)}
                className="h-4 w-4 rounded accent-[#06525c]"
              />
              <span>Exigir 4 últimos dígitos do WhatsApp por padrão ao abrir links do portal</span>
            </label>

            {pixErro && (
              <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                {pixErro}
              </p>
            )}

            {!isSplit && pixTestPreview && (
              <div
                className="flex flex-col items-center gap-2 rounded-lg border bg-white p-3 text-center"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                <p className="text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Prévia de teste: R$ 10,00 (Leia no app do banco para validar)
                </p>
                <img
                  src={pixTestPreview.qrDataUrl}
                  alt="QR Code Pix de Teste"
                  className="h-36 w-36 rounded-lg border p-1"
                  style={{ borderColor: 'var(--p-border)' }}
                />
                <p className="w-full break-all rounded bg-[#f7f9f8] p-2 font-mono text-[10px]" style={{ color: 'var(--p-muted)' }}>
                  {pixTestPreview.brcode}
                </p>
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleTestPixQr()}
                className="ui-transition min-h-11 rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
              >
                Testar QR Code Pix (R$ 10,00)
              </button>
              <button
                type="submit"
                className="ui-transition min-h-11 rounded-lg px-4 py-2 text-xs font-semibold active:scale-[0.98]"
                style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
              >
                Salvar Configuração Pix
              </button>
            </div>
          </form>

          {/* Caixa Livre & Mensagens WhatsApp */}
          <form onSubmit={handleSavePrefs} className="space-y-4 rounded-xl border bg-white p-4 sm:p-5" style={{ borderColor: 'var(--p-border)' }}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                <MessageSquare className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                Caixa Livre e Mensagens do WhatsApp
              </h3>
              {salvoMsg && <span className="text-xs font-semibold" style={{ color: 'var(--p-success-ink)' }}>{salvoMsg}</span>}
            </div>

            <div>
              <label htmlFor="cfg-reserva" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Reserva / Dinheiro em Caixa Livre (Opcional)
              </label>
              <input
                id="cfg-reserva"
                type="text"
                inputMode="decimal"
                value={reservaInput}
                onChange={(e) => setReservaInput(e.target.value)}
                placeholder="Ex: 26.000,00"
                className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
              <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
                Se preencher, o resumo mostra também quanto você tem livre em caixa ({formatBRL(parseBRLToCents(reservaInput))}).
              </p>
            </div>

            <div>
              <label htmlFor="cfg-lembrete" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Texto padrão de cobrança no WhatsApp
              </label>
              <textarea
                id="cfg-lembrete"
                rows={3}
                value={tplLembrete}
                onChange={(e) => setTplLembrete(e.target.value)}
                className="w-full rounded-lg border bg-white p-2.5 text-xs"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px]" style={{ color: 'var(--p-muted)' }}>
                  Inserir variável:
                </span>
                {TOKEN_PILLS.map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => appendTokenToReminder(tok)}
                    className="rounded-md border px-2 py-0.5 text-[11px] font-semibold hover:bg-[#ebf0ee]"
                    style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink)', backgroundColor: 'var(--p-bg)' }}
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="cfg-recibo" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Texto padrão de recibo após pagamento
              </label>
              <textarea
                id="cfg-recibo"
                rows={2}
                value={tplRecibo}
                onChange={(e) => setTplRecibo(e.target.value)}
                className="w-full rounded-lg border bg-white p-2.5 text-xs"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="ui-transition min-h-11 rounded-lg border px-4 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                Salvar Mensagens e Caixa
              </button>
            </div>
          </form>
        </div>

        {/* Coluna direita de pré-visualização no layout largo */}
        {isSplit && (
          <div className="space-y-5 lg:col-span-5">
            <section
              aria-label="Pré-visualização ao vivo do QR Code Pix"
              className="space-y-3 rounded-xl border bg-white p-4 sm:p-5"
              style={{ borderColor: 'var(--p-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Prévia do QR Code Pix
                </h3>
                <span
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                  style={
                    pixEnabled
                      ? { backgroundColor: 'var(--p-success-bg)', borderColor: 'var(--p-success-border)', color: 'var(--p-success-ink)' }
                      : { backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)', color: 'var(--p-muted)' }
                  }
                >
                  {pixEnabled ? 'Ativo' : 'Desativado'}
                </span>
              </div>

              {pixTestPreview ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border p-4 text-center" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
                  <p className="text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    Teste de R$ 10,00 (Aponte a câmera do banco para validar)
                  </p>
                  <img
                    src={pixTestPreview.qrDataUrl}
                    alt="QR Code Pix de Teste"
                    className="h-44 w-44 rounded-xl border bg-white p-2"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                  <p className="w-full break-all rounded-lg border bg-white p-2.5 text-left font-mono text-[10px]" style={{ borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}>
                    {pixTestPreview.brcode}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border p-5 text-center" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
                  <QrCode className="mx-auto h-9 w-9" style={{ color: 'var(--p-muted)' }} />
                  <p className="mt-2 text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    Nenhuma prévia gerada ainda
                  </p>
                  <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
                    Preencha sua chave Pix à esquerda e clique em <strong>Testar QR Code Pix (R$ 10,00)</strong> para validar antes de liberar aos clientes.
                  </p>
                </div>
              )}
            </section>

            <section
              aria-label="Pré-visualização da mensagem de WhatsApp"
              className="space-y-3 rounded-xl border bg-white p-4 sm:p-5"
              style={{ borderColor: 'var(--p-border)' }}
            >
              <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                <Smartphone className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                Prévia da Cobrança no WhatsApp
              </h3>
              <div
                className="rounded-xl border p-3.5 text-xs whitespace-pre-wrap"
                style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
              >
                {previewWhatsappText}
              </div>
              <p className="text-[11px]" style={{ color: 'var(--p-muted)' }}>
                Exemplo simulado para Luciana Silva (dia 16, R$ 1.400,00).
              </p>
            </section>

            {/* Dados do Credor para o Termo de Empréstimo */}
            <form onSubmit={handleSaveCredor} className="space-y-3 rounded-xl border bg-white p-4 sm:p-5" style={{ borderColor: 'var(--p-border)' }}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  <FileSignature className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                  Dados do Credor (Termo Jurídico A4)
                </h3>
                {credorSalvoMsg && (
                  <span className="text-xs font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                    {credorSalvoMsg}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="cfg-credor-nome" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    Nome completo / Razão social
                  </label>
                  <input
                    id="cfg-credor-nome"
                    type="text"
                    value={credorNome}
                    onChange={(e) => setCredorNome(e.target.value)}
                    placeholder="Ex: Raimundo Nonato Silva"
                    className="min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                </div>
                <div>
                  <label htmlFor="cfg-credor-doc" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    CPF ou CNPJ do Credor
                  </label>
                  <input
                    id="cfg-credor-doc"
                    type="text"
                    value={credorDoc}
                    onChange={(e) => setCredorDoc(e.target.value)}
                    placeholder="000.000.000-00"
                    className="tabular-nums min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                </div>
                <div>
                  <label htmlFor="cfg-credor-cidade" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    Cidade / UF (Foro do termo)
                  </label>
                  <input
                    id="cfg-credor-cidade"
                    type="text"
                    value={credorCidade}
                    onChange={(e) => setCredorCidade(e.target.value)}
                    placeholder="Ex: São Paulo/SP"
                    className="min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                </div>
                <div>
                  <label htmlFor="cfg-credor-end" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    Endereço (Opcional)
                  </label>
                  <input
                    id="cfg-credor-end"
                    type="text"
                    value={credorEnd}
                    onChange={(e) => setCredorEnd(e.target.value)}
                    placeholder="Rua, bairro..."
                    className="min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="ui-transition min-h-10 rounded-lg px-4 py-1.5 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                >
                  Salvar Dados do Credor
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
