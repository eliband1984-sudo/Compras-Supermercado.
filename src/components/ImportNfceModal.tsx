import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileCode2,
  Loader2,
  QrCode,
  Upload,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  CategoryId,
  InputUnit,
  ParsedNfceDraft,
  ParsedQrInfo,
  Purchase,
} from '../types';
import { parseNfceQrCode, parseNfceXml } from '../lib/nfceParser';
import { computeNormalizedPrice, formatBRL, formatUnitPrice, unitToBase } from '../lib/units';

interface ImportNfceModalProps {
  existingAccessKeys: Set<string>;
  onClose: () => void;
  onConfirmImport: (draft: ParsedNfceDraft) => void;
}

type ImportMode = 'photo' | 'qr' | 'xml';

const INPUT_UNITS: InputUnit[] = ['kg', 'g', 'L', 'ml', 'un', 'pct', 'cx', 'dz'];

export const ImportNfceModal: React.FC<ImportNfceModalProps> = ({
  existingAccessKeys,
  onClose,
  onConfirmImport,
}) => {
  const [mode, setMode] = useState<ImportMode>('photo');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<ParsedNfceDraft | null>(null);

  // QR state
  const [qrInput, setQrInput] = useState('');
  const [qrInfo, setQrInfo] = useState<ParsedQrInfo | null>(null);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  // XML / text state
  const [xmlOrText, setXmlOrText] = useState('');

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  const compressImageToBase64 = (file: File): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1800;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Falha ao preparar imagem.'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
          resolve({ base64: dataUrl, mimeType: 'image/jpeg' });
        };
        img.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
        img.src = String(reader.result);
      };
      reader.onerror = () => reject(new Error('Erro ao abrir o arquivo.'));
      reader.readAsDataURL(file);
    });
  };

  const handlePhotoUpload = async (file: File) => {
    setError('');
    setLoading(true);
    try {
      const { base64, mimeType } = await compressImageToBase64(file);
      const res = await fetch('/api/nfce/parse-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao ler a foto da nota fiscal.');
      }
      setDraft({
        storeName: data.storeName || 'Estabelecimento',
        cnpj: data.cnpj,
        uf: data.uf,
        date: data.date || new Date().toISOString().slice(0, 10),
        totalPaid: Number(data.totalPaid) || 0,
        discountTotal: Number(data.discountTotal) || undefined,
        accessKey: data.accessKey,
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
        source: 'nfce_photo',
        items: Array.isArray(data.items) ? data.items : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar foto.');
    } finally {
      setLoading(false);
    }
  };

  const decodeQrFromImage = async (file: File) => {
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, img.width, img.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (!code || !code.data) {
          setError('Nenhum QR Code nítido foi encontrado nessa imagem. Tente aproximar ou usar a aba Foto do Cupom.');
          return;
        }
        setQrInput(code.data);
        const parsed = parseNfceQrCode(code.data);
        if (!parsed) {
          setError('QR Code lido, mas não parece ser uma URL ou chave NFC-e válida.');
          return;
        }
        setQrInfo(parsed);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const startCameraScan = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Câmera não disponível neste navegador. Envie uma foto do QR Code ou cole o link.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');

          const tick = () => {
            const video = videoRef.current;
            if (!video || !streamRef.current) return;
            if (video.readyState === video.HAVE_ENOUGH_DATA && ctx) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height);
              if (code?.data) {
                const parsed = parseNfceQrCode(code.data);
                if (parsed) {
                  setQrInput(code.data);
                  setQrInfo(parsed);
                  stopCamera();
                  return;
                }
              }
            }
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        }
      }, 100);
    } catch {
      setError('Permissão de câmera negada. Você pode enviar uma foto ou colar a URL do QR Code.');
      setScanning(false);
    }
  };

  const handleDecodeQrText = () => {
    setError('');
    const parsed = parseNfceQrCode(qrInput);
    if (!parsed) {
      setError('Cole uma URL de consulta SEFAZ (?p=...) ou uma chave de acesso de 44 dígitos.');
      return;
    }
    setQrInfo(parsed);
  };

  const handleParseXmlOrText = async () => {
    setError('');
    const trimmed = xmlOrText.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('<')) {
      const parsed = parseNfceXml(trimmed);
      if (!parsed) {
        setError('XML inválido ou não compatível com o padrão NFC-e/NF-e.');
        return;
      }
      setDraft(parsed);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/nfce/parse-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao interpretar o texto.');
      }
      setDraft({
        storeName: data.storeName || 'Estabelecimento',
        cnpj: data.cnpj,
        uf: data.uf,
        date: data.date || new Date().toISOString().slice(0, 10),
        totalPaid: Number(data.totalPaid) || 0,
        discountTotal: Number(data.discountTotal) || undefined,
        accessKey: data.accessKey,
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
        source: 'nfce_qr',
        items: Array.isArray(data.items) ? data.items : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao interpretar texto.');
    } finally {
      setLoading(false);
    }
  };

  const handleXmlFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setXmlOrText(content);
      const parsed = parseNfceXml(content);
      if (parsed) {
        setDraft(parsed);
      } else {
        setError('Não foi possível ler este arquivo XML como NFC-e.');
      }
    };
    reader.readAsText(file);
  };

  const isDuplicateKey = Boolean(
    draft?.accessKey && existingAccessKeys.has(draft.accessKey.replace(/\D/g, '')),
  );
  const qrDuplicate = Boolean(
    qrInfo?.accessKey && existingAccessKeys.has(qrInfo.accessKey),
  );

  const sourceLabel = (src: Purchase['source']) =>
    src === 'nfce_xml' ? 'XML NFC-e' : src === 'nfce_qr' ? 'QR Code / Texto' : 'Foto OCR';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-nfce-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl bg-white border border-[#E1E6E2] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E1E6E2] flex items-center justify-between">
          <div>
            <h2 id="import-nfce-title" className="text-base font-semibold text-[#18211C]">
              Importar NFC-e
            </h2>
            <p className="text-xs text-[#4E5B54]">
              Extração sem retenção no servidor · dados salvos localmente
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar importação"
            className="p-2 rounded-lg text-[#4E5B54] hover:bg-[#EFF2F0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Review Step */}
        {draft ? (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-[#15803D]">
                <CheckCircle2 className="w-4 h-4" />
                Revise antes de salvar ({sourceLabel(draft.source)})
              </div>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="text-xs text-[#4E5B54] underline cursor-pointer"
              >
                Trocar nota
              </button>
            </div>

            {isDuplicateKey && (
              <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 px-4 py-3 text-xs text-[#92400E] flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Esta chave de acesso de 44 dígitos já está registrada no seu histórico. Confirme apenas se deseja importar novamente.
                </span>
              </div>
            )}

            {draft.warnings && draft.warnings.length > 0 && (
              <div className="rounded-xl border border-[#E1E6E2] bg-[#FAFBFB] px-4 py-3 text-xs text-[#4E5B54] space-y-1">
                {draft.warnings.map((w, i) => (
                  <p key={i}>• {w}</p>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#4E5B54] mb-1">Estabelecimento</label>
                <input
                  type="text"
                  value={draft.storeName}
                  onChange={(e) => setDraft({ ...draft, storeName: e.target.value })}
                  className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#4E5B54] mb-1">Data</label>
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                  className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#4E5B54]">
                Itens detectados ({draft.items.length})
              </h3>
              {draft.items.map((item, idx) => {
                const norm = computeNormalizedPrice(
                  item.quantity,
                  item.packSize,
                  item.unit,
                  item.totalPaid,
                  item.discount || 0,
                );
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-[#E1E6E2] bg-[#FAFBFB] p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        value={item.canonicalName}
                        onChange={(e) => {
                          const next = [...draft.items];
                          next[idx] = { ...item, canonicalName: e.target.value };
                          setDraft({ ...draft, items: next });
                        }}
                        className="flex-1 min-w-[180px] rounded-lg border border-[#E1E6E2] bg-white px-2.5 py-1.5 text-sm font-medium"
                      />
                      <select
                        value={item.category}
                        onChange={(e) => {
                          const next = [...draft.items];
                          next[idx] = { ...item, category: e.target.value as CategoryId };
                          setDraft({ ...draft, items: next });
                        }}
                        className="rounded-lg border border-[#E1E6E2] bg-white px-2 py-1.5 text-xs"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft({ ...draft, items: draft.items.filter((_, i) => i !== idx) });
                        }}
                        aria-label="Remover item"
                        className="p-1.5 text-[#6B7871] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-center text-xs">
                      <div>
                        <span className="text-[11px] text-[#4E5B54]">Qtd.</span>
                        <input
                          type="number"
                          step="0.001"
                          value={item.quantity}
                          onChange={(e) => {
                            const next = [...draft.items];
                            next[idx] = { ...item, quantity: parseFloat(e.target.value) || 0 };
                            setDraft({ ...draft, items: next });
                          }}
                          className="w-full rounded border border-[#E1E6E2] bg-white px-2 py-1 font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[11px] text-[#4E5B54]">Embalagem</span>
                        <div className="flex gap-1">
                          <input
                            type="number"
                            step="0.01"
                            value={item.packSize}
                            onChange={(e) => {
                              const next = [...draft.items];
                              next[idx] = { ...item, packSize: parseFloat(e.target.value) || 1 };
                              setDraft({ ...draft, items: next });
                            }}
                            className="w-full rounded border border-[#E1E6E2] bg-white px-1.5 py-1 font-mono"
                          />
                          <select
                            value={item.unit}
                            onChange={(e) => {
                              const next = [...draft.items];
                              next[idx] = { ...item, unit: e.target.value as InputUnit };
                              setDraft({ ...draft, items: next });
                            }}
                            className="rounded border border-[#E1E6E2] bg-white px-1 py-1 text-xs"
                          >
                            {INPUT_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#4E5B54]">Pago (R$)</span>
                        <input
                          type="number"
                          step="0.01"
                          value={item.totalPaid}
                          onChange={(e) => {
                            const next = [...draft.items];
                            next[idx] = { ...item, totalPaid: parseFloat(e.target.value) || 0 };
                            setDraft({ ...draft, items: next });
                          }}
                          className="w-full rounded border border-[#E1E6E2] bg-white px-2 py-1 font-mono"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-2 sm:text-right">
                        <span className="block text-[11px] text-[#4E5B54]">Normalizado</span>
                        <span className="font-mono tabular-nums font-semibold text-[#16523A]">
                          {formatUnitPrice(norm.normalizedUnitPrice, unitToBase(item.unit))}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[#E1E6E2] flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#4E5B54]">Total da nota</p>
                <p className="font-mono tabular-nums text-lg font-bold text-[#18211C]">
                  {formatBRL(
                    draft.items.reduce((s, i) => s + i.totalPaid - (i.discount || 0), 0) || draft.totalPaid,
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-lg border border-[#E1E6E2] px-4 py-2.5 text-sm font-medium text-[#4E5B54] cursor-pointer min-h-[44px]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={draft.items.length === 0}
                  onClick={() => {
                    onConfirmImport(draft);
                    handleClose();
                  }}
                  className="rounded-lg bg-[#16523A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] disabled:opacity-50 cursor-pointer min-h-[44px]"
                >
                  Confirmar e salvar
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Mode Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#EFF2F0] rounded-xl">
              <button
                type="button"
                onClick={() => { stopCamera(); setMode('photo'); setError(''); }}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap min-h-[40px] ${
                  mode === 'photo' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
                }`}
              >
                <Camera className="w-3.5 h-3.5" /> Foto OCR
              </button>
              <button
                type="button"
                onClick={() => { stopCamera(); setMode('qr'); setError(''); }}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap min-h-[40px] ${
                  mode === 'qr' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" /> QR Code
              </button>
              <button
                type="button"
                onClick={() => { stopCamera(); setMode('xml'); setError(''); }}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap min-h-[40px] ${
                  mode === 'xml' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5" /> XML / Texto
              </button>
            </div>

            {mode === 'photo' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                <div className="md:col-span-5 rounded-xl overflow-hidden border border-[#E1E6E2] bg-[#EFF2F0] aspect-[4/3]">
                  <img
                    src="/src/assets/images/nfce_receipt_guide_1798337890642.jpg"
                    alt="Exemplo de leitura de cupom fiscal NFC-e em superfície clara"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="md:col-span-7 space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#18211C]">
                      Ler foto do cupom fiscal (DANFCe)
                    </h3>
                    <p className="text-xs text-[#4E5B54] mt-1 leading-relaxed">
                      Funciona para notas de todos os estados, mesmo sem internet na SEFAZ. Alinhe o cupom em local iluminado para melhor precisão.
                    </p>
                  </div>

                  <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#B7C2BA] bg-[#FAFBFB] p-6 text-center cursor-pointer hover:border-[#16523A] hover:bg-[#EAF2EE]/40 transition-colors">
                    {loading ? (
                      <div className="flex flex-col items-center gap-2 text-[#16523A]">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span className="text-sm font-medium">Lendo itens da nota fiscal...</span>
                      </div>
                    ) : (
                      <>
                        <Upload className="w-6 h-6 text-[#16523A]" />
                        <span className="mt-2 text-sm font-medium text-[#18211C]">
                          Tirar foto ou escolher imagem
                        </span>
                        <span className="mt-1 text-xs text-[#4E5B54]">
                          JPG, PNG ou WebP até 7 MB
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={loading}
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handlePhotoUpload(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            )}

            {mode === 'qr' && (
              <div className="space-y-4">
                <p className="text-xs text-[#4E5B54] leading-relaxed">
                  Decodificação offline dos padrões SEFAZ <strong>QR Code v2.00</strong> e <strong>v3.00 (NT 2025.001)</strong>, além de emissão em contingência. Extrai CNPJ, UF, número, série e chave de 44 dígitos.
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  {!scanning ? (
                    <button
                      type="button"
                      onClick={startCameraScan}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#16523A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] cursor-pointer min-h-[44px]"
                    >
                      <Camera className="w-4 h-4" /> Abrir câmera QR
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="rounded-lg border border-[#E1E6E2] px-4 py-2.5 text-sm font-medium text-[#18211C] cursor-pointer min-h-[44px]"
                    >
                      Parar câmera
                    </button>
                  )}

                  <label className="inline-flex items-center gap-2 rounded-lg border border-[#E1E6E2] bg-white px-4 py-2.5 text-sm font-medium text-[#18211C] hover:bg-[#EFF2F0] cursor-pointer min-h-[44px]">
                    <Upload className="w-4 h-4" /> Ler QR de imagem
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) decodeQrFromImage(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {scanning && (
                  <div className="rounded-xl overflow-hidden border border-[#E1E6E2] bg-black aspect-video relative">
                    <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                  </div>
                )}

                <div className="space-y-2">
                  <label htmlFor="qr-text" className="block text-xs font-medium text-[#4E5B54]">
                    Ou cole a URL do QR Code / chave de 44 dígitos
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="qr-text"
                      type="text"
                      value={qrInput}
                      onChange={(e) => setQrInput(e.target.value)}
                      placeholder="https://www.sefaz.../qrcode?p=3526...|3|1"
                      className="flex-1 rounded-lg border border-[#E1E6E2] px-3 py-2.5 font-mono text-xs min-h-[44px]"
                    />
                    <button
                      type="button"
                      onClick={handleDecodeQrText}
                      className="rounded-lg bg-[#18211C] px-4 py-2.5 text-xs font-medium text-white cursor-pointer min-h-[44px] whitespace-nowrap"
                    >
                      Decodificar
                    </button>
                  </div>
                </div>

                {qrInfo && (
                  <div className="rounded-xl border border-[#E1E6E2] bg-[#FAFBFB] p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#18211C]">
                        NFC-e decodificada (QR v{qrInfo.qrVersion})
                      </span>
                      <span className="text-[#4E5B54]">
                        {qrInfo.contingency ? 'Contingência offline' : 'Emissão normal'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono tabular-nums text-[#4E5B54]">
                      <div>UF: <strong className="text-[#18211C]">{qrInfo.uf || '—'}</strong></div>
                      <div>Série: <strong className="text-[#18211C]">{qrInfo.series || '—'}</strong></div>
                      <div>Nº: <strong className="text-[#18211C]">{qrInfo.number || '—'}</strong></div>
                      <div className="col-span-2">CNPJ: <strong className="text-[#18211C]">{qrInfo.cnpjFormatted || '—'}</strong></div>
                      <div>Mês: <strong className="text-[#18211C]">{qrInfo.yearMonth || '—'}</strong></div>
                    </div>
                    <p className="font-mono text-[11px] text-[#4E5B54] break-all">
                      Chave: {qrInfo.accessKey}
                    </p>
                    {qrDuplicate && (
                      <p className="text-[#92400E] font-medium">
                        Atenção: esta chave já existe no seu histórico local.
                      </p>
                    )}
                    <p className="pt-2 border-t border-[#E1E6E2] text-[#4E5B54] leading-relaxed">
                      Por causa de CAPTCHAs estaduais da SEFAZ, use a aba <strong>Foto OCR</strong> para extrair os itens automaticamente ou cole o conteúdo da página / XML na aba <strong>XML / Texto</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={() => setMode('photo')}
                      className="rounded-lg bg-[#16523A] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
                    >
                      Extrair itens via Foto do Cupom
                    </button>
                  </div>
                )}
              </div>
            )}

            {mode === 'xml' && (
              <div className="space-y-4">
                <p className="text-xs text-[#4E5B54] leading-relaxed">
                  Importe o arquivo <strong>XML oficial da NFC-e</strong> (leitura 100% local e precisa, sem envio à nuvem) ou cole o texto copiado da página de consulta da SEFAZ.
                </p>

                <label className="inline-flex items-center gap-2 rounded-lg border border-[#E1E6E2] bg-white px-4 py-2.5 text-sm font-medium text-[#18211C] hover:bg-[#EFF2F0] cursor-pointer min-h-[44px]">
                  <Upload className="w-4 h-4" /> Carregar arquivo .xml
                  <input
                    type="file"
                    accept=".xml,text/xml,application/xml"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleXmlFile(file);
                      e.target.value = '';
                    }}
                  />
                </label>

                <textarea
                  rows={7}
                  value={xmlOrText}
                  onChange={(e) => setXmlOrText(e.target.value)}
                  placeholder="Cole aqui o XML <nfeProc>...</nfeProc> ou o texto completo dos itens do cupom..."
                  className="w-full rounded-xl border border-[#E1E6E2] p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#16523A]/20 focus:border-[#16523A]"
                />

                <button
                  type="button"
                  disabled={loading || !xmlOrText.trim()}
                  onClick={handleParseXmlOrText}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#16523A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] disabled:opacity-50 cursor-pointer min-h-[44px]"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {xmlOrText.trim().startsWith('<') ? 'Ler XML localmente' : 'Interpretar texto'}
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#B91C1C]/30 bg-[#FEE2E2]/50 px-4 py-3 text-xs text-[#991B1B]"
              >
                {error}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
