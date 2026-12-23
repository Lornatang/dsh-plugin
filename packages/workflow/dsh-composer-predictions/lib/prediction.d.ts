import type { LlmCallConfig } from '@deepseek-ai/dsh-llm';
import { type Session } from '@deepseek-ai/dsh-session';
export interface PredictionInput {
    readonly turnSeq: number;
    readonly route: Pick<LlmCallConfig, 'provider' | 'model'>;
    readonly transcript: readonly {
        role: 'user' | 'assistant';
        text: string;
    }[];
}
export declare function predictionInput(session: Session): Promise<PredictionInput | null>;
export declare function parseSuggestion(response: string): string | null;
