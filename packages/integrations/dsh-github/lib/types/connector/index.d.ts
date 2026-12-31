import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import { Downloads, type Token } from './api.js';
import type { Operation } from './tools.js';
export declare class Connector {
    #private;
    private readonly token;
    private readonly lifetime;
    private readonly timeout;
    private readonly cli;
    readonly files: Downloads;
    constructor(token: Token, lifetime: AbortSignal, timeout: number, cli: boolean);
    login(): Promise<string>;
    tools(readOnly: boolean): Generator<Operation, void, unknown>;
    definition(name: string, tool: Operation, redact: (value: unknown) => unknown, onError: (e: unknown) => never): ToolDefinition;
    close(): Promise<void>;
}
