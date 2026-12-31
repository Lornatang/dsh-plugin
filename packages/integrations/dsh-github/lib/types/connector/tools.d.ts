import { z } from 'zod';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import { Api, type Row } from './api.js';
export { z };
/** Explicit null on a nullable connector option means omission, never deletion. */
export declare function opt<T extends z.ZodType>(value: T): z.ZodPipe<z.ZodOptional<z.ZodNullable<T>>, z.ZodTransform<Awaited<NonNullable<z.infer<T>>> | undefined, z.infer<T> | null | undefined>>;
export declare const str: z.ZodString;
export declare const id: z.ZodInt;
export declare const limit: z.ZodOptional<z.ZodInt>;
export declare const bool: z.ZodOptional<z.ZodBoolean>;
export declare const repoName: z.ZodString;
export declare const short: {
    repo_full_name: z.ZodString;
};
export declare const full: {
    repository_full_name: z.ZodString;
};
export declare const pr: {
    repo_full_name: z.ZodString;
    pr_number: z.ZodInt;
};
export declare const pull: {
    repository_full_name: z.ZodString;
    pr_number: z.ZodInt;
};
export declare const selector: {
    repository_full_name: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | undefined, string | null | undefined>>;
    repository_url: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | undefined, string | null | undefined>>;
    repository_id: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodInt>>, z.ZodTransform<number | undefined, number | null | undefined>>;
};
export declare const page: {
    page: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodInt>>, z.ZodTransform<number | undefined, number | null | undefined>>;
    per_page: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodInt>>, z.ZodTransform<number | undefined, number | null | undefined>>;
};
export declare const state: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodEnum<{
    closed: "closed";
    open: "open";
}>>>, z.ZodTransform<NonNullable<"closed" | "open"> | undefined, "closed" | "open" | null | undefined>>;
export declare const ok: {
    success: boolean;
};
export interface Operation {
    name: string;
    description: string;
    write: boolean;
    parameters: ToolDefinition['parameters'];
    run(api: Api, args: unknown): Promise<Row>;
}
export declare const read: <S extends z.ZodRawShape>(name: string, description: string, shape: S, run: (api: Api, args: z.output<z.ZodObject<S>>) => Promise<Row>) => Operation;
export declare const write: <S extends z.ZodRawShape>(name: string, description: string, shape: S, run: (api: Api, args: z.output<z.ZodObject<S>>) => Promise<Row>) => Operation;
export declare function display(title: string, url: string): {
    display_title: string;
    display_url: string;
    title: string;
    url: string;
};
export declare function fromUrl(input: string): string;
export declare function selected(args: {
    repository_full_name?: string;
    repository_url?: string;
    repository_id?: number;
}): string;
export declare function issueLink(repo: string, number: number): {
    display_title: string;
    display_url: string;
    title: string;
    url: string;
};
