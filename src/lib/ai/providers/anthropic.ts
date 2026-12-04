import type { AIInferenceRequest, AIInferenceResponse, AIProviderAdapter } from '../types';

export const AnthropicAdapter: AIProviderAdapter = {
  slug: 'anthropic',
  displayName: 'Anthropic Claude (API Credits Required)',
  defaultModel: 'claude-3-5-haiku-latest',
  isFreeTierEligible: false,

  async generate(request: AIInferenceRequest, apiKey: string): Promise<AIInferenceResponse> {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.defaultModel,
        max_tokens: request.maxTokens ?? 700,
        temperature: request.temperature ?? 0.3,
        system: request.systemPrompt,
        messages: [{ role: 'user', content: request.userPrompt }],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };

    const text = data.content?.map((b) => b.text ?? '').join('\n').trim() ?? '';
    if (!text) {
      throw new Error('Anthropic API returned an empty completion.');
    }

    return {
      provider: 'anthropic',
      model: this.defaultModel,
      text,
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
      isLiveRemoteCall: true,
    };
  },
};
