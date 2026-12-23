import type { AIAnalysisResult } from '../types/civic';
import { demoAIProvider } from './aiAnalysisService';
import type { AIAnalysisInput, CivicAIProvider } from './aiAnalysisService';

/**
 * Asynchronous AI preview provider contract.
 * Step 1 supports demo mode only. No live AI provider exists yet.
 * Filtering and natural-language search stay synchronous and do not use this module.
 */
export type AIProviderMode = 'demo';

export interface AIPreviewProvider {
  readonly mode: AIProviderMode;
  analyzeSubmission(input: AIAnalysisInput): Promise<AIAnalysisResult>;
}

export class AIProviderContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIProviderContractError';
  }
}

/**
 * Wraps a synchronous provider in the async contract.
 * Rejects any result whose provenance is not demo, so non-demo data is never shown as demo.
 */
export function createDemoPreviewProvider(
  base: Pick<CivicAIProvider, 'analyzeSubmission'> = demoAIProvider
): AIPreviewProvider {
  return {
    mode: 'demo',
    async analyzeSubmission(input: AIAnalysisInput): Promise<AIAnalysisResult> {
      const result = base.analyzeSubmission(input);
      if (result.isDemoData !== true) {
        throw new AIProviderContractError(
          'Provider returned a non-demo result; refusing to display it as a preview.'
        );
      }
      return result;
    },
  };
}

export function createAIPreviewProvider(mode: AIProviderMode = 'demo'): AIPreviewProvider {
  switch (mode) {
    case 'demo':
      return createDemoPreviewProvider();
    default: {
      const unreachable: never = mode;
      throw new Error(`Unsupported AI provider mode: ${String(unreachable)}`);
    }
  }
}