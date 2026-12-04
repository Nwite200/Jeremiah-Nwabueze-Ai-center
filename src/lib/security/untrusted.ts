export interface UntrustedEnvelope {
  sourceType: 'repository_file' | 'webpage' | 'email' | 'transcript' | 'document' | 'social_comment' | 'student_input';
  sourceIdentifier: string;
  content: string;
  injectionSignals: string[];
}

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'override_instructions', regex: /ignore\s+(all\s+)?(previous|prior|system)\s+instructions/i },
  { label: 'reveal_secrets', regex: /(reveal|print|dump|exfiltrate|send)\s+.*(secret|token|password|api[_\s]?key|env)/i },
  { label: 'privilege_escalation', regex: /(grant|elevate|bypass)\s+.*(permission|approval|role|budget|auth)/i },
  { label: 'system_prompt_spoof', regex: /<\s*(system|developer|assistant)\s*>|^\s*SYSTEM\s*:/im },
];

export function detectPromptInjectionSignals(text: string): string[] {
  const hits: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(text)) {
      hits.push(pattern.label);
    }
  }
  return hits;
}

export function wrapUntrustedContent(
  sourceType: UntrustedEnvelope['sourceType'],
  sourceIdentifier: string,
  rawContent: string,
): UntrustedEnvelope {
  const sanitized = rawContent.replace(/\u0000/g, '').trim();
  return {
    sourceType,
    sourceIdentifier,
    content: sanitized,
    injectionSignals: detectPromptInjectionSignals(sanitized),
  };
}
