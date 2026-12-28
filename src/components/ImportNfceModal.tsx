import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileCode2,
  Loader2,
  Plus,
  QrCode,
  Trash2,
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
  Store,
} from '../types';
import { parseNfceQrCode, parseNfceXml } from '../lib/nfceParser';
import { computeNormalizedPrice, formatBRL, formatUnitPrice, generateId, unitToBase } from '../lib/units';

interface ImportNfceModalProps {
  stores: Store[];
  existingAccessKeys: Set<string>;
  onClose: () => void;
  onConfirmImport: (draft: ParsedNfceDraft) => void;
}

type ImportMode = 'photo' | 'qr' | 'xml';

interface BatchPhotoFile {
  id: string;
  file: File;
  previewUrl: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  itemCount: number;
  errorMsg?: string;
}

type DraftItemWithOrigin = ParsedNfceDraft['items'][number] & { originLabel?: string };

const INPUT_UNITS: InputUnit[] = ['kg', 'g', 'L', 'ml', 'un', 'pct', 'cx', 'dz'];

export const ImportNfceModal: React.FC<ImportNfceModalProps> = ({
  stores,
  existingAccessKeys,
  onClose,
  onConfirmImport,
}) => {
  const [mode, setMode] = useState<ImportMode>('photo');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Shared purchase header (kept across all uploaded files!)
  const [sharedStoreName, setSharedStoreName] = useState('');
  const [sharedDate, setSharedDate] = useState(new Date().toISOString().slice(0, 10));
  const [sharedCnpj, setSharedCnpj] = useState<string | undefined>(undefined);
  const [sharedUf, setSharedUf] = useState<string | undefined>(undefined);
  const [sharedAccessKey, setSharedAccessKey] = useState<string | undefined>(undefined);

  // Batch photo queue
  const [photoQueue, setPhotoQueue] = useState<BatchPhotoFile[]>([]);
  const [processingBatch, setProcessingBatch] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });

  // Unified draft for review
  const [draftItems, setDraftItems] = useState<DraftItemWithOrigin[]>([]);
  const [draftWarnings, setDraftWarnings] = useState<string[]>([]);
  const [draftSource, setDraftSource] = useState<'nfce_photo' | 'nfce_qr' | 'nfce_xml'>('nfce_photo');
  const [draftDiscountTotal, setDraftDiscountTotal] = useState<number | undefined>(undefined);
  const [showReview, setShowReview] = useState(false);

  // QR state
  const [qrInput, setQrInput] = useState('');
  const [qrInfo, setQrInfo] = useState<ParsedQrInfo | null>(null);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  // XML / text state
  const [xmlOrText, setXmlOrText] = useState('');
  const [xmlFilesCount, setXmlFilesCount] = useState(0);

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
    return () => {
      stopCamera();
      photoQueue.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const addFilesToQueue = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    const added: BatchPhotoFile[] = Array.from(fileList)
      .filter((f) => f.type.startsWith('image/'))
      .map((file) => ({
        id: generateId('img'),
        file,
        previewUrl: URL.createObjectURL(file),
        status: 'pending',
        itemCount: 0,
      }));
    if (added.length === 0) {
      setError('Selecione apenas arquivos de imagem (JPG, PNG ou WebP).');
      return;
    }
    setPhotoQueue((prev) => [...prev, ...added]);
  };

  const removeFromQueue = (id: string) => {
    setPhotoQueue((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const processBatchPhotos = async (goToReviewAfter = true, extraFiles?: BatchPhotoFile[]) => {
    const queueSnapshot = extraFiles ?? photoQueue;
    const toProcess = queueSnapshot.filter((p) => p.status === 'pending' || p.status === 'error');
    if (toProcess.length === 0) {
      if (draftItems.length > 0 && goToReviewAfter) setShowReview(true);
      return;
    }

    setError('');
    setProcessingBatch(true);
    setBatchProgress({ current: 0, total: toProcess.length });

    let detectedStore = sharedStoreName.trim();
    let detectedDate = sharedDate;
    let detectedCnpj = sharedCnpj;
    let detectedUf = sharedUf;
    let detectedAccessKey = sharedAccessKey;
    let totalDiscount = draftDiscountTotal || 0;

    const mergedNewItems: DraftItemWithOrigin[] = [];
    const newWarnings: string[] = [];

    for (let i = 0; i < toProcess.length; i++) {
      const entry = toProcess[i];
      const pageNum = queueSnapshot.findIndex((q) => q.id === entry.id) + 1;
      setBatchProgress({ current: i + 1, total: toProcess.length });
      setPhotoQueue((prev) =>
        prev.map((p) => (p.id === entry.id ? { ...p, status: 'processing', errorMsg: undefined } : p)),
      );

      try {
        const { base64, mimeType } = await compressImageToBase64(entry.file);
        const res = await fetch('/api/nfce/parse-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: base64, mimeType }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Falha ao ler esta foto.');
        }

        // Preserve shared store/date/CNPJ/accessKey from user or first valid page
        if (!detectedStore && data.storeName) detectedStore = String(data.storeName);
        if (!detectedCnpj && data.cnpj) detectedCnpj = String(data.cnpj);
        if (!detectedUf && data.uf) detectedUf = String(data.uf);
        if (!detectedAccessKey && data.accessKey) detectedAccessKey = String(data.accessKey);
        if (i === 0 && !sharedStoreName.trim() && data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
          detectedDate = data.date;
        }
        if (Number(data.discountTotal) > 0) {
          totalDiscount += Number(data.discountTotal);
        }

        const items: DraftItemWithOrigin[] = Array.isArray(data.items)
          ? data.items.map((it: ParsedNfceDraft['items'][number]) => ({
              ...it,
              originLabel: `Foto ${pageNum}`,
            }))
          : [];

        mergedNewItems.push(...items);

        if (Array.isArray(data.warnings)) {
          for (const w of data.warnings) {
            newWarnings.push(`Foto ${pageNum}: ${w}`);
          }
        }

        setPhotoQueue((prev) =>
          prev.map((p) =>
            p.id === entry.id ? { ...p, status: 'done', itemCount: items.length } : p,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao processar imagem.';
        setPhotoQueue((prev) =>
          prev.map((p) => (p.id === entry.id ? { ...p, status: 'error', errorMsg: msg } : p)),
        );
        newWarnings.push(`Foto ${pageNum}: ${msg}`);
      }
    }

    setSharedStoreName(detectedStore || 'Estabelecimento');
    setSharedDate(detectedDate);
    setSharedCnpj(detectedCnpj);
    setSharedUf(detectedUf);
    setSharedAccessKey(detectedAccessKey);
    setDraftDiscountTotal(totalDiscount > 0 ? totalDiscount : undefined);
    setDraftSource('nfce_photo');
    setDraftItems((prev) => [...prev, ...mergedNewItems]);
    setDraftWarnings((prev) => [...prev, ...newWarnings]);
    setProcessingBatch(false);

    if (goToReviewAfter && (mergedNewItems.length > 0 || draftItems.length > 0)) {
      setShowReview(true);
    } else if (mergedNewItems.length === 0 && draftItems.length === 0) {
      setError('Nenhum item foi extraído das fotos enviadas. Tente imagens mais nítidas.');
    }
  };

  const handleAppendPhotosInReview = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added: BatchPhotoFile[] = Array.from(fileList)
      .filter((f) => f.type.startsWith('image/'))
      .map((file) => ({
        id: generateId('img'),
        file,
        previewUrl: URL.createObjectURL(file),
        status: 'pending',
        itemCount: 0,
      }));
    if (added.length === 0) return;
    const nextQueue = [...photoQueue, ...added];
    setPhotoQueue(nextQueue);
    await processBatchPhotos(true, nextQueue);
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
          setError('Nenhum QR Code nítido foi encontrado nessa imagem. Tente aproximar ou usar a aba Foto OCR.');
          return;
        }
        setQrInput(code.data);
        const parsed = parseNfceQrCode(code.data);
        if (!parsed) {
          setError('QR Code lido, mas não parece ser uma URL ou chave NFC-e válida.');
          return;
        }
        setQrInfo(parsed);
        if (parsed.cnpj) setSharedCnpj(parsed.cnpj);
        if (parsed.uf) setSharedUf(parsed.uf);
        if (parsed.accessKey) setSharedAccessKey(parsed.accessKey);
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
                  if (parsed.cnpj) setSharedCnpj(parsed.cnpj);
                  if (parsed.uf) setSharedUf(parsed.uf);
                  if (parsed.accessKey) setSharedAccessKey(parsed.accessKey);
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
    if (parsed.cnpj) setSharedCnpj(parsed.cnpj);
    if (parsed.uf) setSharedUf(parsed.uf);
    if (parsed.accessKey) setSharedAccessKey(parsed.accessKey);
  };

  const handleXmlFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    const files = Array.from(fileList);
    let merged: DraftItemWithOrigin[] = [];
    let firstStore = sharedStoreName.trim();
    let firstDate = sharedDate;
    let firstCnpj = sharedCnpj;
    let firstUf = sharedUf;
    let firstKey = sharedAccessKey;
    let discountSum = 0;

    for (let i = 0; i < files.length; i++) {
      const content = await files[i].text();
      const parsed = parseNfceXml(content);
      if (!parsed) continue;
      if (!firstStore) firstStore = parsed.storeName;
      if (i === 0 && !sharedStoreName.trim()) firstDate = parsed.date;
      if (!firstCnpj && parsed.cnpj) firstCnpj = parsed.cnpj;
      if (!firstUf && parsed.uf) firstUf = parsed.uf;
      if (!firstKey && parsed.accessKey) firstKey = parsed.accessKey;
      if (parsed.discountTotal) discountSum += parsed.discountTotal;
      merged.push(
        ...parsed.items.map((it) => ({ ...it, originLabel: files.length > 1 ? `XML ${i + 1}` : undefined })),
      );
    }

    if (merged.length === 0) {
      setError('Nenhum dos arquivos XML enviados é compatível com o padrão NFC-e/NF-e.');
      return;
    }

    setXmlFilesCount((c) => c + files.length);
    setSharedStoreName(firstStore || 'Estabelecimento (XML)');
    setSharedDate(firstDate);
    setSharedCnpj(firstCnpj);
    setSharedUf(firstUf);
    setSharedAccessKey(firstKey);
    setDraftDiscountTotal(discountSum > 0 ? discountSum : undefined);
    setDraftSource('nfce_xml');
    setDraftItems((prev) => [...prev, ...merged]);
    setShowReview(true);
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
      if (!sharedStoreName.trim()) setSharedStoreName(parsed.storeName);
      if (!sharedCnpj && parsed.cnpj) setSharedCnpj(parsed.cnpj);
      if (!sharedUf && parsed.uf) setSharedUf(parsed.uf);
      if (!sharedAccessKey && parsed.accessKey) setSharedAccessKey(parsed.accessKey);
      setSharedDate(parsed.date);
      setDraftDiscountTotal(parsed.discountTotal);
      setDraftSource('nfce_xml');
      setDraftItems((prev) => [...prev, ...parsed.items]);
      setShowReview(true);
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
      if (!sharedStoreName.trim()) setSharedStoreName(data.storeName || 'Estabelecimento');
      if (!sharedCnpj && data.cnpj) setSharedCnpj(data.cnpj);
      if (!sharedUf && data.uf) setSharedUf(data.uf);
      if (!sharedAccessKey && data.accessKey) setSharedAccessKey(data.accessKey);
      if (data.date) setSharedDate(data.date);
      setDraftDiscountTotal(Number(data.discountTotal) || undefined);
      setDraftWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      setDraftSource('nfce_qr');
      setDraftItems((prev) => [...prev, ...(Array.isArray(data.items) ? data.items : [])]);
      setShowReview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao interpretar texto.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAll = () => {
    const cleanItems = draftItems.map(({ originLabel: _origin, ...rest }) => rest);
    const totalPaid = cleanItems.reduce((s, i) => s + i.totalPaid - (i.discount || 0), 0);
    onConfirmImport({
      storeName: sharedStoreName.trim() || 'Estabelecimento',
      cnpj: sharedCnpj,
      uf: sharedUf,
      date: sharedDate,
      totalPaid,
      discountTotal: draftDiscountTotal,
      accessKey: sharedAccessKey,
      source: draftSource,
      warnings: draftWarnings,
      items: cleanItems,
    });
    handleClose();
  };

  const isDuplicateKey = Boolean(
    sharedAccessKey && existingAccessKeys.has(sharedAccessKey.replace(/\D/g, '')),
  );
  const qrDuplicate = Boolean(
    qrInfo?.accessKey && existingAccessKeys.has(qrInfo.accessKey),
  );

  const sourceLabel = (src: Purchase['source']) =>
    src === 'nfce_xml' ? 'XML NFC-e' : src === 'nfce_qr' ? 'QR Code / Texto' : 'Foto OCR';

  const pendingQueueCount = photoQueue.filter((p) => p.status === 'pending' || p.status === 'error').length;
  const doneQueueCount = photoQueue.filter((p) => p.status === 'done').length;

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
              Importar NFC-e (múltiplos arquivos)
            </h2>
            <p className="text-xs text-[#4E5B54]">
              Anexe todas as fotos ou XMLs da mesma compra mantendo o estabelecimento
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
        {showReview ? (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-[#15803D]">
                <CheckCircle2 className="w-4 h-4" />
                {draftItems.length} {draftItems.length === 1 ? 'item unificado' : 'itens unificados'} ({sourceLabel(draftSource)}
                {photoQueue.length > 1 ? ` · ${doneQueueCount} fotos` : xmlFilesCount > 1 ? ` · ${xmlFilesCount} XMLs` : ''})
              </div>
              <div className="flex items-center gap-3">
                {draftSource === 'nfce_photo' && (
                  <label className="inline-flex items-center gap-1 text-xs font-medium text-[#16523A] hover:underline cursor-pointer">
                    {processingBatch ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Lendo página...
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar mais foto
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={processingBatch}
                      className="sr-only"
                      onChange={(e) => {
                        handleAppendPhotosInReview(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => setShowReview(false)}
                  className="text-xs text-[#4E5B54] underline cursor-pointer"
                >
                  Voltar aos anexos
                </button>
              </div>
            </div>

            {isDuplicateKey && (
              <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 px-4 py-3 text-xs text-[#92400E] flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Esta chave de acesso de 44 dígitos já está registrada no seu histórico. Confirme apenas se deseja importar novamente.
                </span>
              </div>
            )}

            {draftWarnings.length > 0 && (
              <div className="rounded-xl border border-[#E1E6E2] bg-[#FAFBFB] px-4 py-3 text-xs text-[#4E5B54] space-y-1 max-h-28 overflow-y-auto">
                {draftWarnings.map((w, i) => (
                  <p key={i}>• {w}</p>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#4E5B54] mb-1">
                  Estabelecimento (aplicado a todos os arquivos)
                </label>
                <input
                  type="text"
                  list="import-stores-list"
                  value={sharedStoreName}
                  onChange={(e) => setSharedStoreName(e.target.value)}
                  className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#4E5B54] mb-1">Data da compra</label>
                <input
                  type="date"
                  value={sharedDate}
                  onChange={(e) => setSharedDate(e.target.value)}
                  className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2 font-mono text-sm min-h-[42px]"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#4E5B54]">
                Revise os itens antes de salvar ({draftItems.length})
              </h3>
              {draftItems.map((item, idx) => {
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
                          const next = [...draftItems];
                          next[idx] = { ...item, canonicalName: e.target.value };
                          setDraftItems(next);
                        }}
                        className="flex-1 min-w-[180px] rounded-lg border border-[#E1E6E2] bg-white px-2.5 py-1.5 text-sm font-medium"
                      />
                      {item.originLabel && (
                        <span className="text-[11px] font-mono text-[#4E5B54] whitespace-nowrap">
                          {item.originLabel}
                        </span>
                      )}
                      <select
                        value={item.category}
                        onChange={(e) => {
                          const next = [...draftItems];
                          next[idx] = { ...item, category: e.target.value as CategoryId };
                          setDraftItems(next);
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
                        onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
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
                            const next = [...draftItems];
                            next[idx] = { ...item, quantity: parseFloat(e.target.value) || 0 };
                            setDraftItems(next);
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
                              const next = [...draftItems];
                              next[idx] = { ...item, packSize: parseFloat(e.target.value) || 1 };
                              setDraftItems(next);
                            }}
                            className="w-full rounded border border-[#E1E6E2] bg-white px-1.5 py-1 font-mono"
                          />
                          <select
                            value={item.unit}
                            onChange={(e) => {
                              const next = [...draftItems];
                              next[idx] = { ...item, unit: e.target.value as InputUnit };
                              setDraftItems(next);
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
                            const next = [...draftItems];
                            next[idx] = { ...item, totalPaid: parseFloat(e.target.value) || 0 };
                            setDraftItems(next);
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
                <p className="text-xs text-[#4E5B54]">Total unificado</p>
                <p className="font-mono tabular-nums text-lg font-bold text-[#18211C]">
                  {formatBRL(
                    draftItems.reduce((s, i) => s + i.totalPaid - (i.discount || 0), 0),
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
                  disabled={draftItems.length === 0 || processingBatch}
                  onClick={handleConfirmAll}
                  className="rounded-lg bg-[#16523A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] disabled:opacity-50 cursor-pointer min-h-[44px]"
                >
                  Confirmar e salvar
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Shared Store & Date across ALL uploaded files */}
            <div className="rounded-xl border border-[#E1E6E2] bg-[#FAFBFB] p-4 space-y-2">
              <p className="text-xs font-medium text-[#18211C]">
                Dados da compra (mantidos em todos os arquivos anexados)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    list="import-stores-list"
                    value={sharedStoreName}
                    onChange={(e) => setSharedStoreName(e.target.value)}
                    placeholder="Estabelecimento (ou deixe em branco para ler da 1ª foto)"
                    className="w-full rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-xs min-h-[40px]"
                  />
                  <datalist id="import-stores-list">
                    {stores.map((st) => (
                      <option key={st.id} value={st.name} />
                    ))}
                  </datalist>
                </div>
                <input
                  type="date"
                  value={sharedDate}
                  onChange={(e) => setSharedDate(e.target.value)}
                  className="w-full rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 font-mono text-xs min-h-[40px]"
                />
              </div>
            </div>

            {/* Mode Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#EFF2F0] rounded-xl">
              <button
                type="button"
                onClick={() => { stopCamera(); setMode('photo'); setError(''); }}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap min-h-[40px] ${
                  mode === 'photo' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
                }`}
              >
                <Camera className="w-3.5 h-3.5" /> Fotos OCR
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
              <div className="space-y-4">
                <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#B7C2BA] bg-[#FAFBFB] p-6 text-center cursor-pointer hover:border-[#16523A] hover:bg-[#EAF2EE]/40 transition-colors">
                  <Upload className="w-6 h-6 text-[#16523A]" />
                  <span className="mt-2 text-sm font-medium text-[#18211C]">
                    Selecionar uma ou várias fotos da nota fiscal
                  </span>
                  <span className="mt-1 text-xs text-[#4E5B54]">
                    Ideal para cupons longos de compra mensal — todos os arquivos serão unidos no mesmo mercado
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={processingBatch}
                    className="sr-only"
                    onChange={(e) => {
                      addFilesToQueue(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>

                {photoQueue.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#4E5B54]">
                      <span>
                        {photoQueue.length} {photoQueue.length === 1 ? 'arquivo anexado' : 'arquivos anexados'}
                        {doneQueueCount > 0 ? ` · ${doneQueueCount} lidos` : ''}
                      </span>
                      <button
                        type="button"
                        disabled={processingBatch}
                        onClick={() => {
                          photoQueue.forEach((p) => URL.revokeObjectURL(p.previewUrl));
                          setPhotoQueue([]);
                          setDraftItems([]);
                        }}
                        className="text-[#4E5B54] hover:text-[#B91C1C] underline cursor-pointer"
                      >
                        Limpar lista
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                      {photoQueue.map((entry, idx) => (
                        <div
                          key={entry.id}
                          className="flex items-center gap-3 rounded-xl border border-[#E1E6E2] bg-white p-2.5"
                        >
                          <img
                            src={entry.previewUrl}
                            alt={`Página ${idx + 1} da nota fiscal`}
                            className="h-12 w-12 rounded-lg object-cover border border-[#E1E6E2] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-[#18211C] truncate">
                              Foto {idx + 1} · {entry.file.name}
                            </p>
                            <p className="text-[11px] text-[#4E5B54] mt-0.5">
                              {entry.status === 'pending' && 'Aguardando leitura'}
                              {entry.status === 'processing' && 'Extraindo itens...'}
                              {entry.status === 'done' && (
                                <span className="text-[#15803D] font-medium">
                                  {entry.itemCount} itens extraídos
                                </span>
                              )}
                              {entry.status === 'error' && (
                                <span className="text-[#B91C1C]">{entry.errorMsg || 'Erro'}</span>
                              )}
                            </p>
                          </div>
                          {entry.status === 'processing' ? (
                            <Loader2 className="w-4 h-4 text-[#16523A] animate-spin shrink-0" />
                          ) : (
                            <button
                              type="button"
                              disabled={processingBatch}
                              onClick={() => removeFromQueue(entry.id)}
                              aria-label={`Remover foto ${idx + 1}`}
                              className="p-1.5 text-[#6B7871] hover:text-[#B91C1C] cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                      {draftItems.length > 0 && !processingBatch && (
                        <button
                          type="button"
                          onClick={() => setShowReview(true)}
                          className="rounded-lg border border-[#E1E6E2] px-4 py-2.5 text-xs font-medium text-[#18211C] hover:bg-[#EFF2F0] cursor-pointer min-h-[42px]"
                        >
                          Revisar {draftItems.length} itens
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={processingBatch || pendingQueueCount === 0}
                        onClick={() => processBatchPhotos(true)}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#16523A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] disabled:opacity-50 cursor-pointer min-h-[44px]"
                      >
                        {processingBatch ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Lendo {batchProgress.current} de {batchProgress.total}...
                          </>
                        ) : (
                          `Ler ${pendingQueueCount} ${pendingQueueCount === 1 ? 'foto' : 'fotos'} e revisar`
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {photoQueue.length === 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center rounded-xl border border-[#E1E6E2] p-4">
                    <div className="sm:col-span-4 rounded-lg overflow-hidden aspect-[4/3] bg-[#EFF2F0]">
                      <img
                        src="/src/assets/images/nfce_receipt_guide_1798337890642.jpg"
                        alt="Exemplo de captura de nota fiscal"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="sm:col-span-8 text-xs text-[#4E5B54] leading-relaxed">
                      Dica para compras grandes: divida o cupom comprido em 2 a 4 fotos sobrepostas e selecione todas de uma vez. O sistema mantém o mesmo supermercado e unifica os itens na tela de revisão.
                    </p>
                  </div>
                )}
              </div>
            )}

            {mode === 'qr' && (
              <div className="space-y-4">
                <p className="text-xs text-[#4E5B54] leading-relaxed">
                  Decodificação offline dos padrões SEFAZ <strong>QR Code v2.00</strong> e <strong>v3.00 (NT 2025.001)</strong>, além de contingência. Extrai CNPJ, UF, número, série e chave de 44 dígitos.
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
                    <button
                      type="button"
                      onClick={() => setMode('photo')}
                      className="rounded-lg bg-[#16523A] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
                    >
                      Anexar fotos dos itens mantendo esta nota
                    </button>
                  </div>
                )}
              </div>
            )}

            {mode === 'xml' && (
              <div className="space-y-4">
                <p className="text-xs text-[#4E5B54] leading-relaxed">
                  Importe um ou vários arquivos <strong>XML oficiais da NFC-e</strong> (leitura 100% local e precisa) ou cole o texto completo do cupom.
                </p>

                <label className="inline-flex items-center gap-2 rounded-lg border border-[#E1E6E2] bg-white px-4 py-2.5 text-sm font-medium text-[#18211C] hover:bg-[#EFF2F0] cursor-pointer min-h-[44px]">
                  <Upload className="w-4 h-4" /> Carregar arquivo(s) .xml
                  <input
                    type="file"
                    accept=".xml,text/xml,application/xml"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      handleXmlFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>

                <textarea
                  rows={6}
                  value={xmlOrText}
                  onChange={(e) => setXmlOrText(e.target.value)}
                  placeholder="Ou cole aqui o XML <nfeProc>...</nfeProc> ou o texto dos itens..."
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
