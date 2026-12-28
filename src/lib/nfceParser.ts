import { InputUnit, ParsedNfceDraft, ParsedQrInfo } from '../types';
import { detectPackFromDescription, guessCategory } from './units';

const UF_CODES: Record<string, string> = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
  '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL',
  '28': 'SE', '29': 'BA', '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP', '41': 'PR',
  '42': 'SC', '43': 'RS', '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF',
};

export function formatCNPJ(cnpj?: string): string | undefined {
  if (!cnpj) return undefined;
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) return cnpj;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
}

export function decodeAccessKey(rawKey: string): {
  accessKey: string;
  uf?: string;
  yearMonth?: string;
  cnpj?: string;
  cnpjFormatted?: string;
  model?: string;
  series?: string;
  number?: string;
  issueDateHint?: string;
} | null {
  const digits = rawKey.replace(/\D/g, '');
  if (digits.length !== 44) return null;

  const ufCode = digits.slice(0, 2);
  const yy = digits.slice(2, 4);
  const mm = digits.slice(4, 6);
  const cnpj = digits.slice(6, 20);
  const model = digits.slice(20, 22);
  const series = String(parseInt(digits.slice(22, 25), 10));
  const number = String(parseInt(digits.slice(25, 34), 10));

  return {
    accessKey: digits,
    uf: UF_CODES[ufCode],
    yearMonth: `20${yy}-${mm}`,
    cnpj,
    cnpjFormatted: formatCNPJ(cnpj),
    model,
    series,
    number,
    issueDateHint: `20${yy}-${mm}-01`,
  };
}

export function parseNfceQrCode(input: string): ParsedQrInfo | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Support pasting raw 44-digit access key directly
  const keyOnly = trimmed.replace(/\D/g, '');
  if (keyOnly.length === 44 && !trimmed.includes('http')) {
    const decoded = decodeAccessKey(keyOnly);
    if (!decoded) return null;
    return {
      rawUrl: '',
      ...decoded,
      qrVersion: 'desconhecida',
      environment: 'producao',
      contingency: false,
    };
  }

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    // Check if pipe-delimited params pasted directly
    const parts = trimmed.split('|');
    if (parts.length >= 3 && parts[0].replace(/\D/g, '').length === 44) {
      return buildQrInfo('', parts);
    }
    return null;
  }

  const pParam = parsedUrl.searchParams.get('p');
  if (pParam) {
    const parts = decodeURIComponent(pParam).split('|');
    if (parts.length >= 3 && parts[0].replace(/\D/g, '').length === 44) {
      return buildQrInfo(trimmed, parts);
    }
  }

  // Legacy v1 chNFe parameter
  const chNFe = parsedUrl.searchParams.get('chNFe');
  if (chNFe && chNFe.replace(/\D/g, '').length === 44) {
    const decoded = decodeAccessKey(chNFe);
    if (!decoded) return null;
    return {
      rawUrl: trimmed,
      ...decoded,
      qrVersion: '2',
      environment: parsedUrl.searchParams.get('tpAmb') === '2' ? 'homologacao' : 'producao',
      contingency: false,
    };
  }

  // Fallback: look for any 44-digit sequence in the URL
  const match = trimmed.match(/\d{44}/);
  if (match) {
    const decoded = decodeAccessKey(match[0]);
    if (!decoded) return null;
    return {
      rawUrl: trimmed,
      ...decoded,
      qrVersion: 'desconhecida',
      environment: 'desconhecido',
      contingency: false,
    };
  }

  return null;
}

function buildQrInfo(rawUrl: string, parts: string[]): ParsedQrInfo | null {
  const decoded = decodeAccessKey(parts[0]);
  if (!decoded) return null;

  const ver = parts[1];
  const qrVersion: '2' | '3' | 'desconhecida' = ver === '2' ? '2' : ver === '3' ? '3' : 'desconhecida';
  const tpAmb = parts[2];
  const environment: 'producao' | 'homologacao' | 'desconhecido' =
    tpAmb === '1' ? 'producao' : tpAmb === '2' ? 'homologacao' : 'desconhecido';

  // v2 online = 5 parts; v2 offline = 8 parts
  // v3 online = 3 parts; v3 offline = 6 to 8 parts
  const contingency =
    (qrVersion === '2' && parts.length >= 7) || (qrVersion === '3' && parts.length >= 5);

  let totalHint: number | undefined;
  let issueDateHint = decoded.issueDateHint;
  if (contingency && parts[3] && parts[4]) {
    const day = parts[3].padStart(2, '0');
    if (decoded.yearMonth && /^\d{2}$/.test(day)) {
      issueDateHint = `${decoded.yearMonth}-${day}`;
    }
    const maybeTotal = parseFloat(parts[4].replace(',', '.'));
    if (Number.isFinite(maybeTotal) && maybeTotal > 0) {
      totalHint = maybeTotal;
    }
  }

  return {
    rawUrl,
    ...decoded,
    qrVersion,
    environment,
    contingency,
    totalHint,
    issueDateHint,
  };
}

function mapXmlUnit(uCom: string): InputUnit {
  const u = uCom.toUpperCase().trim();
  if (u === 'KG' || u === 'KGS' || u === 'KILO') return 'kg';
  if (u === 'G' || u === 'GR' || u === 'GRS') return 'g';
  if (u === 'L' || u === 'LT' || u === 'LTS' || u === 'LITRO') return 'L';
  if (u === 'ML') return 'ml';
  if (u === 'DZ') return 'dz';
  if (u === 'CX' || u === 'FD') return 'cx';
  if (u === 'PCT' || u === 'PC' || u === 'PT') return 'pct';
  return 'un';
}

export function parseNfceXml(xmlText: string): ParsedNfceDraft | null {
  if (!xmlText.trim().startsWith('<')) return null;

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) return null;

  const infNFe = doc.getElementsByTagName('infNFe')[0];
  if (!infNFe) return null;

  const idAttr = infNFe.getAttribute('Id') || '';
  const accessKeyMatch = idAttr.match(/\d{44}/);
  const accessKey = accessKeyMatch ? accessKeyMatch[0] : undefined;

  const emit = doc.getElementsByTagName('emit')[0];
  const storeName =
    emit?.getElementsByTagName('xFant')[0]?.textContent?.trim() ||
    emit?.getElementsByTagName('xNome')[0]?.textContent?.trim() ||
    'Estabelecimento (XML)';
  const cnpj = emit?.getElementsByTagName('CNPJ')[0]?.textContent?.trim();
  const uf = emit?.getElementsByTagName('UF')[0]?.textContent?.trim();

  const dhEmi =
    doc.getElementsByTagName('dhEmi')[0]?.textContent?.trim() ||
    doc.getElementsByTagName('dEmi')[0]?.textContent?.trim();
  const date = dhEmi && /^\d{4}-\d{2}-\d{2}/.test(dhEmi)
    ? dhEmi.slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const totalEl = doc.getElementsByTagName('ICMSTot')[0];
  const vNF = parseFloat(totalEl?.getElementsByTagName('vNF')[0]?.textContent || '0');
  const vDescTotal = parseFloat(totalEl?.getElementsByTagName('vDesc')[0]?.textContent || '0');

  const detNodes = Array.from(doc.getElementsByTagName('det'));
  const items: ParsedNfceDraft['items'] = [];

  for (const det of detNodes) {
    const prod = det.getElementsByTagName('prod')[0];
    if (!prod) continue;
    const rawDescription = prod.getElementsByTagName('xProd')[0]?.textContent?.trim() || 'Item';
    const qCom = parseFloat(prod.getElementsByTagName('qCom')[0]?.textContent || '1');
    const uComRaw = prod.getElementsByTagName('uCom')[0]?.textContent?.trim() || 'UN';
    const vProd = parseFloat(prod.getElementsByTagName('vProd')[0]?.textContent || '0');
    const vDesc = parseFloat(prod.getElementsByTagName('vDesc')[0]?.textContent || '0');

    let unit = mapXmlUnit(uComRaw);
    let packSize = 1;
    let quantity = Number.isFinite(qCom) && qCom > 0 ? qCom : 1;

    if (unit !== 'kg' && unit !== 'L' && unit !== 'g' && unit !== 'ml') {
      const detected = detectPackFromDescription(rawDescription);
      if (detected) {
        packSize = detected.packSize;
        unit = detected.unit;
      }
    }

    items.push({
      rawDescription,
      canonicalName: cleanProductTitle(rawDescription),
      category: guessCategory(rawDescription),
      quantity,
      unit,
      packSize,
      totalPaid: Number.isFinite(vProd) ? vProd : 0,
      discount: Number.isFinite(vDesc) && vDesc > 0 ? vDesc : undefined,
      confidence: 'alta',
    });
  }

  return {
    storeName,
    cnpj,
    uf,
    date,
    totalPaid: Number.isFinite(vNF) && vNF > 0 ? vNF : items.reduce((s, i) => s + i.totalPaid - (i.discount || 0), 0),
    discountTotal: Number.isFinite(vDescTotal) && vDescTotal > 0 ? vDescTotal : undefined,
    accessKey,
    source: 'nfce_xml',
    items,
  };
}

function cleanProductTitle(raw: string): string {
  const lower = raw
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
