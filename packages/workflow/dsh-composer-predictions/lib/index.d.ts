import type { Context } from '@deepseek-ai/cordis';
declare module '@deepseek-ai/dsh-llm/types' {
    interface LlmRequestPurposeMap {
        'composer-prediction': true;
    }
}
export declare const name = "composer-predictions";
export declare const inject: string[];
export declare function apply(ctx: Context): void;
