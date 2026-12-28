import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const MAX_IMAGE_BASE64_BYTES = 10 * 1024 * 1024; // ~7.5MB binary

let sharedAi: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedAi;
}

const NFCE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    storeName: { type: 'string', description: 'Nome fantasia ou razão social do supermercado/estabelecimento' },
    cnpj: { type: 'string', description: 'CNPJ com apenas 14 dígitos, se visível' },
    uf: { type: 'string', description: 'Sigla do estado (UF) com 2 letras, se visível' },
    date: { type: 'string', description: 'Data da compra no formato YYYY-MM-DD' },
    totalPaid: { type: 'number', description: 'Valor total líquido pago na nota em reais (R$)' },
    discountTotal: { type: 'number', description: 'Soma dos descontos da nota em reais, se houver' },
    accessKey: { type: 'string', description: 'Chave de acesso de 44 dígitos apenas números, se legível' },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'Alertas sobre trechos borrados, desbotados ou soma divergente',
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rawDescription: { type: 'string', description: 'Texto original do item exatamente como no cupom' },
          canonicalName: { type: 'string', description: 'Nome legível em português expandindo abreviações de PDV (ex: Arroz Branco Tipo 1)' },
          category: {
            type: 'string',
            enum: ['mercearia', 'hortifruti', 'acougue', 'laticinios', 'padaria', 'bebidas', 'limpeza', 'higiene', 'congelados', 'outros'],
          },
          quantity: { type: 'number', description: 'Quantidade comprada (ex: 2 ou 0.745 para peso variável)' },
          unit: {
            type: 'string',
            enum: ['kg', 'g', 'L', 'ml', 'un', 'pct', 'cx', 'dz'],
            description: 'Unidade do tamanho da embalagem ou peso (ex: se descrição diz 500G, use g; se 5KG, use kg)',
          },
          packSize: {
            type: 'number',
            description: 'Tamanho da embalagem na unidade informada (ex: 5 para 5KG, 500 para 500G, 1 para item pesável em KG)',
          },
          totalPaid: { type: 'number', description: 'Valor bruto total dessa linha em reais (R$)' },
          discount: { type: 'number', description: 'Desconto específico dessa linha em reais (R$), 0 se não houver' },
          confidence: {
            type: 'string',
            enum: ['alta', 'media', 'baixa'],
          },
        },
        required: ['rawDescription', 'canonicalName', 'category', 'quantity', 'unit', 'packSize', 'totalPaid', 'confidence'],
      },
    },
  },
  required: ['storeName', 'date', 'totalPaid', 'items'],
};

const SYSTEM_INSTRUCTION = `Você é um extrator especializado em cupons fiscais brasileiros (NFC-e / DANFCe / SAT).
Sua função é ler imagens ou textos de notas de supermercado do Brasil e devolver um JSON estruturado estrito.
Regras:
1. Converta valores monetários com vírgula brasileira para número decimal com ponto (ex: "29,90" -> 29.9).
2. Para cada item, preserve o texto original em rawDescription e expanda abreviações de PDV em canonicalName (ex: "LT INT PIRAC 1L" -> "Leite Integral UHT", "ARR T1 5KG" -> "Arroz Branco Tipo 1", "CAFE PILAO 500G" -> "Café Torrado e Moído").
3. Detecte o tamanho real da embalagem (packSize e unit) a partir da descrição: "5KG" -> packSize: 5, unit: "kg"; "500G" -> packSize: 500, unit: "g"; "500ML" -> packSize: 500, unit: "ml"; "20UN" -> packSize: 20, unit: "un". Para itens vendidos por peso na balança (ex: "0,745 KG x 18,90"), use quantity: 0.745, packSize: 1, unit: "kg".
4. Não invente itens ausentes. Se um trecho estiver borrado ou ilegível, marque confidence como "baixa" e registre em warnings.
5. Para accessKey, retorne apenas se houver exatamente 44 dígitos legíveis (sem espaços).
6. Para date, use YYYY-MM-DD (se não visível, use a data atual).`;

function safeParseJson(raw: string | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, ocrConfigured: Boolean(getGeminiClient()) });
  });

  // Stateless NFC-e photo OCR route (store: false — zero server retention)
  app.post('/api/nfce/parse-image', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Chave GEMINI_API_KEY não configurada no servidor. Configure em Settings > Secrets para usar OCR por foto.',
        });
        return;
      }

      const body = (req.body ?? {}) as { imageBase64?: unknown; mimeType?: unknown };
      if (typeof body.imageBase64 !== 'string' || body.imageBase64.length < 32) {
        res.status(400).json({ error: 'Imagem inválida ou vazia.' });
        return;
      }
      if (body.imageBase64.length > MAX_IMAGE_BASE64_BYTES) {
        res.status(413).json({ error: 'A imagem é muito grande. Envie uma foto menor que 7 MB.' });
        return;
      }

      const mimeType = typeof body.mimeType === 'string' && ALLOWED_IMAGE_MIME.has(body.mimeType.toLowerCase())
        ? body.mimeType.toLowerCase()
        : 'image/jpeg';

      // Strip data URL prefix if present
      const cleanBase64 = body.imageBase64.includes(',')
        ? body.imageBase64.split(',')[1]
        : body.imageBase64;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: SYSTEM_INSTRUCTION,
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: `Extraia todos os dados desta nota fiscal / cupom de supermercado brasileiro. Hoje é ${new Date().toISOString().slice(0, 10)}.`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: NFCE_JSON_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const parsed = safeParseJson(interaction.output_text);
      if (!parsed || !Array.isArray(parsed.items)) {
        res.status(422).json({
          error: 'Não foi possível interpretar os itens da foto. Tente uma imagem mais nítida e bem iluminada.',
        });
        return;
      }

      res.json({
        ...parsed,
        source: 'nfce_photo',
      });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 429) {
        res.status(429).json({ error: 'Limite temporário de leitura atingido. Aguarde alguns instantes e tente novamente.' });
        return;
      }
      if (status === 400 || status === 403) {
        res.status(502).json({ error: 'Erro de autenticação com o serviço de leitura. Verifique a chave em Settings > Secrets.' });
        return;
      }
      console.error('OCR error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Falha ao processar a imagem da nota fiscal.' });
    }
  });

  // Stateless NFC-e pasted text extraction route (store: false)
  app.post('/api/nfce/parse-text', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Chave GEMINI_API_KEY não configurada no servidor. Use importação por XML ou cadastro manual.',
        });
        return;
      }

      const body = (req.body ?? {}) as { text?: unknown };
      if (typeof body.text !== 'string' || body.text.trim().length < 10) {
        res.status(400).json({ error: 'Cole um texto de cupom fiscal válido.' });
        return;
      }
      if (body.text.length > 40_000) {
        res.status(413).json({ error: 'Texto muito longo (máximo 40 mil caracteres).' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: SYSTEM_INSTRUCTION,
        input: `Extraia todos os dados do seguinte texto de cupom / NFC-e brasileira:\n\n${body.text.trim()}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: NFCE_JSON_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const parsed = safeParseJson(interaction.output_text);
      if (!parsed || !Array.isArray(parsed.items)) {
        res.status(422).json({ error: 'Não foi possível extrair os itens do texto informado.' });
        return;
      }

      res.json({
        ...parsed,
        source: 'nfce_qr',
      });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 429) {
        res.status(429).json({ error: 'Limite temporário atingido. Tente novamente em instantes.' });
        return;
      }
      console.error('Text parse error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Falha ao interpretar o texto da nota fiscal.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Despensa Clara server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
