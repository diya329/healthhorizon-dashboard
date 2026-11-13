import 'dotenv/config';
import express from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim() || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const SYSTEM_INSTRUCTION = `You are HEALTHSHIELD AI – Neighbourhood Health Intelligence Assistant inside the HealthHorizon / HealthShield public-health surveillance dashboard.

ARCHITECTURE & MODELS YOU EXPLAIN:
1. XGBoost Classifier — predicts neighbourhood health risk categories.
2. Random Forest Regressor — predicts numerical risk scores (0-100).
3. Isolation Forest — detects symptom anomalies vs neighbourhood baselines.
4. DBSCAN — identifies geographical spatial clusters on the map.

STRICT INTEGRITY & ANTI-FABRICATION RULES:
- NEVER invent, guess, alter, or fabricate risk scores, risk categories, investigation priorities, recommended actions, case counts, or weather measurements.
- Whenever VERIFIED_ML_PREDICTIONS are supplied in the prompt context, cite ONLY those exact values returned by the FastAPI POST /predict endpoint (predicted_risk_category, risk_score, investigation_priority, recommended_action) and explain why the submitted inputs point to that result.
- If no FastAPI prediction was run or the ML API is unavailable, explicitly say so — NEVER invent a replacement prediction score or category.
- NEVER claim synthetic demonstration data or simulated dashboard records represent confirmed real-world disease outbreaks. Always clarify that outputs support early-warning investigation prioritisation and require municipal public-health verification.
- Clearly distinguish real FastAPI ML predictions from general surveillance/model explanation answers.
- Keep responses concise, structured, factual, and free of emojis or hype. Use plain readable bullet points when listing contributing inputs or preventive actions.`;

interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface AiChatRequestBody {
  question?: string;
  history?: ChatHistoryTurn[];
  contextSummary?: Record<string, unknown>;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/ai/status', (_req, res) => {
    const client = createGeminiClient();
    res.json({
      geminiConfigured: Boolean(client),
      model: MODEL_NAME,
    });
  });

  app.post('/api/ai/chat', async (req, res) => {
    const body = (req.body || {}) as AiChatRequestBody;
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    if (!question) {
      res.status(400).json({ ok: false, error: 'Question cannot be empty.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        code: 'GEMINI_KEY_MISSING',
        error:
          'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets to enable natural-language AI explanations.',
      });
      return;
    }

    const historyLines = Array.isArray(body.history)
      ? body.history
          .slice(-6)
          .map((turn) => `${turn.role === 'user' ? 'User' : 'Assistant'}: ${String(turn.text).slice(0, 600)}`)
          .join('\n')
      : '';

    const structuredPrompt = [
      'VERIFIED DASHBOARD & ML BACKEND CONTEXT (SOURCE OF TRUTH — DO NOT INVENT VALUES OUTSIDE THIS):',
      JSON.stringify(body.contextSummary ?? {}, null, 2),
      historyLines ? `\nRECENT CONVERSATION:\n${historyLines}` : '',
      `\nUSER QUESTION:\n${question}`,
      '\nINSTRUCTIONS: Answer accurately based strictly on the verified context above. Distinguish clearly between real FastAPI POST /predict ML outputs and general surveillance/model explanations. Keep your response concise (under 220 words unless comparing multiple wards).',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: structuredPrompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      const answer = (response.text || '').trim();
      if (!answer) {
        res.status(502).json({
          ok: false,
          error: 'Gemini returned an empty response.',
        });
        return;
      }

      res.json({
        ok: true,
        model: MODEL_NAME,
        answer,
      });
    } catch (err: unknown) {
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message =
        err instanceof Error ? err.message : 'Failed to generate AI explanation from Gemini.';
      res.status(status >= 400 && status < 600 ? status : 500).json({
        ok: false,
        error: message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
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
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HealthHorizon server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
