import { AIProviderConfig } from '../../core/types';

export type AIAssistantMode =
  | 'cours'
  | 'documentaire'
  | 'revision'
  | 'academique'
  | 'organisation'
  | 'quiz';

export const AI_MODE_LABELS: Record<AIAssistantMode, { label: string; description: string; systemPrompt: string }> = {
  cours: {
    label: 'Assistant de cours',
    description: 'Explique un chapitre difficile, clarifie les notions vues en séance et résume vos notes.',
    systemPrompt:
      "Tu es l'Assistant de cours de LK University OS. Explique clairement les notions universitaires, donne des exemples concrets et structure tes réponses en français.",
  },
  documentaire: {
    label: 'Assistant documentaire',
    description: 'Analyse le texte de vos documents personnels et répond à vos questions à partir de leur contenu.',
    systemPrompt:
      "Tu es l'Assistant documentaire de LK University OS. Analyse uniquement les extraits de documents fournis par l'étudiant et indique explicitement si une information n'y figure pas.",
  },
  revision: {
    label: 'Assistant de révision',
    description: 'Propose des stratégies de mémorisation active et des plans d’entraînement ciblés.',
    systemPrompt:
      "Tu es l'Assistant de révision de LK University OS. Aide l'étudiant à consolider ses chapitres faibles avec des méthodes actives et progressives.",
  },
  academique: {
    label: 'Assistant académique',
    description: 'Aide à comprendre vos crédits, prioriser vos rattrapages et préparer vos examens.',
    systemPrompt:
      "Tu es l'Assistant académique de LK University OS. Donne des conseils pragmatiques sur la gestion des semestres, UE, crédits et rattrapages.",
  },
  organisation: {
    label: 'Assistant organisation',
    description: 'Optimise votre semaine, vos projets de groupe et la répartition de vos rendus.',
    systemPrompt:
      "Tu es l'Assistant organisation de LK University OS. Aide l'étudiant à structurer ses priorités hebdomadaires sans surcharge.",
  },
  quiz: {
    label: 'Générateur de questionnaires',
    description: 'Crée des QCM ou flashcards à partir d’un chapitre ou d’une séance de cours.',
    systemPrompt:
      "Tu es le Générateur de questionnaires de LK University OS. Produis des questions précises avec réponses et explications courtes en français.",
  },
};

export interface AIRequestResult {
  ok: boolean;
  providerUsed?: string;
  modelUsed?: string;
  text?: string;
  error?: string;
  quotaExceededProviders: string[];
}

export async function checkServerGeminiStatus(): Promise<{ available: boolean; model: string }> {
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) return { available: false, model: 'gemini-4-hydrogen' };
    const data = (await res.json()) as {
      providers?: { gemini?: { available?: boolean; model?: string } };
    };
    return {
      available: Boolean(data.providers?.gemini?.available),
      model: data.providers?.gemini?.model || 'gemini-4-hydrogen',
    };
  } catch {
    return { available: false, model: 'gemini-4-hydrogen' };
  }
}

export async function runLKAIRequest(params: {
  mode: AIAssistantMode;
  prompt: string;
  contextSummary?: string;
  providers: AIProviderConfig[];
  customApiKey?: string;
  onQuotaIncrement: (providerId: AIProviderConfig['id']) => void;
}): Promise<AIRequestResult> {
  const { mode, prompt, contextSummary, providers, customApiKey, onQuotaIncrement } = params;
  const today = new Date().toISOString().slice(0, 10);

  const ordered = [...providers]
    .filter((p) => p.enabled)
    .sort((a, b) => a.priority - b.priority);

  if (ordered.length === 0) {
    return {
      ok: false,
      error:
        "Aucun fournisseur LK AI n'est activé. L'application fonctionne normalement sans IA ; vous pouvez activer un fournisseur dans les paramètres LK AI ci-contre.",
      quotaExceededProviders: [],
    };
  }

  const fullPrompt = contextSummary
    ? `Contexte universitaire de l'utilisateur :\n${contextSummary}\n\nDemande :\n${prompt}`
    : prompt;
  const systemInstruction = AI_MODE_LABELS[mode].systemPrompt;

  const quotaExceededProviders: string[] = [];
  const errors: string[] = [];

  for (const provider of ordered) {
    const usedToday = provider.lastQuotaResetDate === today ? provider.dailyQuotaUsed : 0;
    if (provider.dailyQuotaLimit > 0 && usedToday >= provider.dailyQuotaLimit) {
      quotaExceededProviders.push(provider.name);
      continue;
    }

    if (provider.id === 'gemini_server') {
      try {
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: fullPrompt,
            systemInstruction,
            model: provider.modelName || 'gemini-4-hydrogen',
          }),
        });
        const data = (await res.json()) as { ok?: boolean; text?: string; error?: string };
        if (res.ok && data.ok && data.text) {
          onQuotaIncrement(provider.id);
          return {
            ok: true,
            providerUsed: provider.name,
            modelUsed: provider.modelName,
            text: data.text,
            quotaExceededProviders,
          };
        }
        errors.push(`${provider.name} : ${data.error || `HTTP ${res.status}`}`);
      } catch (err) {
        errors.push(`${provider.name} : ${err instanceof Error ? err.message : 'Hors ligne'}`);
      }
    } else if (provider.id === 'openai_compatible' || provider.id === 'custom_webhook') {
      if (!provider.endpointUrl?.trim()) {
        errors.push(`${provider.name} : URL du point de terminaison non renseignée.`);
        continue;
      }
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (customApiKey?.trim()) {
          headers['Authorization'] = `Bearer ${customApiKey.trim()}`;
        }
        const res = await fetch(provider.endpointUrl.trim(), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: provider.modelName,
            messages: [
              { role: 'system', content: systemInstruction },
              { role: 'user', content: fullPrompt },
            ],
          }),
        });
        if (!res.ok) {
          errors.push(`${provider.name} : HTTP ${res.status}`);
          continue;
        }
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          text?: string;
        };
        const text = data.choices?.[0]?.message?.content || data.text;
        if (text) {
          onQuotaIncrement(provider.id);
          return {
            ok: true,
            providerUsed: provider.name,
            modelUsed: provider.modelName,
            text,
            quotaExceededProviders,
          };
        }
        errors.push(`${provider.name} : Réponse vide.`);
      } catch (err) {
        errors.push(`${provider.name} : ${err instanceof Error ? err.message : 'Erreur réseau'}`);
      }
    }
  }

  return {
    ok: false,
    quotaExceededProviders,
    error:
      errors.length > 0
        ? `Aucun fournisseur disponible n'a pu répondre :\n• ${errors.join('\n• ')}`
        : quotaExceededProviders.length > 0
        ? `Quota quotidien atteint pour : ${quotaExceededProviders.join(', ')}.`
        : 'Aucun fournisseur IA configuré.',
  };
}
