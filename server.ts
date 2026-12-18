import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim().length < 10) {
    return null;
  }
  return key.trim();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'LK University OS',
      geminiConfigured: Boolean(getGeminiApiKey()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ai/status', (_req, res) => {
    const hasGemini = Boolean(getGeminiApiKey());
    res.json({
      ok: true,
      providers: {
        gemini: {
          available: hasGemini,
          model: 'gemini-4-hydrogen',
          mode: hasGemini ? 'server_proxy' : 'unconfigured',
        },
      },
    });
  });

  app.post('/api/ai/chat', async (req, res) => {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          "Le fournisseur Gemini n'est pas configuré sur le serveur (GEMINI_API_KEY absente). L'application fonctionne pleinement sans IA, ou vous pouvez configurer un fournisseur compatible dans LK AI.",
      });
      return;
    }

    const { prompt, systemInstruction, model } = req.body as {
      prompt?: string;
      systemInstruction?: string;
      model?: string;
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ ok: false, error: 'Le message est requis.' });
      return;
    }

    const selectedModel = model === 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: selectedModel,
        input: prompt.slice(0, 24000),
        system_instruction:
          systemInstruction ||
          "Tu es LK AI, l'assistant académique personnel de LK University OS. Réponds en français de manière structurée, précise et pédagogique.",
        store: false,
      });

      res.json({
        ok: true,
        provider: 'gemini',
        model: selectedModel,
        text: interaction.output_text || '',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erreur fournisseur Gemini';
      res.status(502).json({
        ok: false,
        code: 'GEMINI_UPSTREAM_ERROR',
        error: `Échec de la requête Gemini : ${message}`,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build introuvable. Exécutez npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LK University OS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
