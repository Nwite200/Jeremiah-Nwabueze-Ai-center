export type AIProviderSlug = 'gemini' | 'openai' | 'anthropic';

export interface AIInferenceRequest {
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
}

export interface AIInferenceResponse {
  provider: AIProviderSlug;
  model: string;
  text: string;
  inputTokens: number;
  outputTokens: number;
  isLiveRemoteCall: boolean;
}

export interface AIProviderAdapter {
  slug: AIProviderSlug;
  displayName: string;
  defaultModel: string;
  isFreeTierEligible: boolean;
  generate(request: AIInferenceRequest, apiKey: string): Promise<AIInferenceResponse>;
}
