import type { AIInferenceRequest, AIInferenceResponse, AIProviderAdapter } from '../types';

export const OpenAIAdapter: AIProviderAdapter = {
  slug: 'openai',
  displayName: 'OpenAI (API Credits Required)',
  defaultModel: 'gpt-4o-mini',
  isFreeTierEligible: false,

  async generate(request: AIInferenceRequest, apiKey: string): Promise<AIInferenceResponse> {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: this.defaultModel,
        temperature: request.temperature ?? 0.3,
        max_tokens: request.maxTokens ?? 700,
        messages: [
          { role: 'system', content: request.systemPrompt },
          { role: 'user', content: request.userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) {
      throw new Error('OpenAI API returned an empty completion.');
    }

    return {
      provider: 'openai',
      model: this.defaultModel,
      text,
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
      isLiveRemoteCall: true,
    };
  },
};
