export declare const predictionPath = "/plugins/composer-predictions";
export interface Prediction {
    readonly turnSeq: number;
    readonly text: string;
}
export declare function predictionKey(event: {
    readonly key: string;
    readonly isComposing: boolean;
    readonly keyCode?: number;
    readonly defaultPrevented?: boolean;
    readonly repeat?: boolean;
    readonly ctrlKey?: boolean;
    readonly metaKey?: boolean;
    readonly altKey?: boolean;
    readonly shiftKey?: boolean;
}, mobile: boolean): 'accept' | 'dismiss' | undefined;
export declare function isSpace(value: string | null): boolean;
