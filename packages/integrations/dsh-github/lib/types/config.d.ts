import z from '@deepseek-ai/schemastery';
export declare const DEFAULT_GITHUB_URL = "https://api.githubcopilot.com/mcp/";
export declare const DEFAULT_TOOLSETS = "context,repos,issues,pull_requests,users,actions";
export declare const DEFAULT_GITHUB_OAUTH_CLIENT_ID = "Ov23liyuutYTU29KMjVg";
export interface Config {
    serverName: string;
    url: string;
    toolCallTimeoutMs: number;
    toolsets: string;
    toolMode: 'auto' | 'codex' | 'mcp';
    readOnly: boolean;
    credentialSource: 'saved' | 'env' | 'gh';
    oauthClientId: string;
    oauthScopes: string;
}
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    serverName: z<string, string, "defined">;
    url: z<string, string, "defined">;
    toolCallTimeoutMs: z<number, number, "defined">;
    toolsets: z<string, string, "defined">;
    toolMode: z<"auto" | "codex" | "mcp", "auto" | "codex" | "mcp", "defined">;
    readOnly: z<boolean, boolean, "defined">;
    credentialSource: z<"env" | "gh" | "saved", "env" | "gh" | "saved", "defined">;
    oauthClientId: z<string, string, "defined">;
    oauthScopes: z<string, string, "defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    serverName: z<string, string, "defined">;
    url: z<string, string, "defined">;
    toolCallTimeoutMs: z<number, number, "defined">;
    toolsets: z<string, string, "defined">;
    toolMode: z<"auto" | "codex" | "mcp", "auto" | "codex" | "mcp", "defined">;
    readOnly: z<boolean, boolean, "defined">;
    credentialSource: z<"env" | "gh" | "saved", "env" | "gh" | "saved", "defined">;
    oauthClientId: z<string, string, "defined">;
    oauthScopes: z<string, string, "defined">;
}>>, "plain">;
