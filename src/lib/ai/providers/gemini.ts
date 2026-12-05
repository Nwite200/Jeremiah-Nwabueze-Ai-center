import type { AIInferenceRequest, AIInferenceResponse, AIProviderAdapter } from '../types';

const DEFAULT_MODEL = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
const FALLBACK_MODELS = [DEFAULT_MODEL, 'gemini-3.5-flash', 'gemini-3.8-flash'].filter(
  (model, index, list) => Boolean(model) && list.indexOf(model) === index,
);

export const GeminiAdapter: AIProviderAdapter = {
  slug: 'gemini',
  displayName: 'Google Gemini (Free Tier Slot)',
  defaultModel: DEFAULT_MODEL,
  isFreeTierEligible: true,

  async generate(request: AIInferenceRequest, apiKey: string): Promise<AIInferenceResponse> {
    let lastError: Error | null = null;

    for (const model of FALLBACK_MODELS) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: request.systemPrompt }],
            },
            contents: [
              {
                role: 'user',
                parts: [{ text: request.userPrompt }],
              },
            ],
            generationConfig: {
              temperature: request.temperature ?? 0.3,
              maxOutputTokens: request.maxTokens ?? 700,
            },
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 240)}`);
        }

        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
        };

        const text =
          data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n').trim() ?? '';
        if (!text) {
          throw new Error('Gemini API returned an empty completion.');
        }

        return {
          provider: 'gemini',
          model,
          text,
          inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
          isLiveRemoteCall: true,
        };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Gemini request failed.');
        // Authentication and quota errors will not be fixed by another model.
        if (/Gemini API error \((401|403|429)\)/.test(lastError.message)) break;
      }
    }

    throw lastError ?? new Error('Gemini API request failed.');
  },
};
