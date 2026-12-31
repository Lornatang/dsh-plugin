export type Row = Record<string, unknown>;
export type Query = Record<string, string | number | boolean | undefined>;
export type Token = string | (() => Promise<string>);
export declare const github = "https://github.com";
export declare function part(value: string): string;
export declare const pathOf: (value: string) => string;
export declare function repository(name: string): string;
export declare function webUrl(value: string): URL;
export declare class GithubError extends Error {
    readonly status: number;
    constructor(status: number, message: string);
}
export declare class Downloads {
    #private;
    save(bytes: Buffer, name: string, mime: string, signal: AbortSignal): Promise<{
        file_name: string;
        mime_type: string;
        file_id: `${string}-${string}-${string}-${string}-${string}`;
        download_url: string;
    }>;
    close(): Promise<void>;
}
interface Request {
    query?: Query;
    method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    accept?: string;
}
/** One bounded API budget per tool invocation, shared by pages and redirects. */
export declare class Api {
    #private;
    private token;
    readonly signal: AbortSignal;
    readonly downloads: Downloads;
    private cli;
    constructor(token: Token, signal: AbortSignal, downloads: Downloads, cli?: boolean);
    json<T = Row>(path: string, options?: Request): Promise<T>;
    text(path: string, accept: string, query?: Query): Promise<string>;
    raw(path: string, accept: string, query?: Query): Promise<Buffer>;
    download(path: string | URL): Promise<{
        bytes: Buffer<ArrayBufferLike>;
        mime: string;
    }>;
    list<T = Row>(path: string, query?: Query, key?: string, limit?: number, accept?: string): Promise<T[]>;
    pages<T = Row>(path: string, query: Query, key?: string, accept?: string): AsyncGenerator<T[]>;
    graphql<T = Row>(query: string, variables: Row): Promise<T>;
}
export {};
