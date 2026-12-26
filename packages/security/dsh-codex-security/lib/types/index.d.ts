import type { SkillRegistration } from '@deepseek-ai/dsh-skill';
import { Config } from './config.js';
import type { Config as ConfigType } from './config.js';
import { SecurityService } from './service.js';
import type { PluginContext } from './types.js';
export declare const name = "codex-security";
export declare const inject: string[];
export { Config };
export declare const version: string;
export { SecurityService };
export type { ConfigType };
/** Bundled skills use single-line metadata. Only declared skills can be registered. */
export declare function loadBundledSkills(packageRoot: string): SkillRegistration[];
export declare function apply(ctx: PluginContext, config?: Partial<ConfigType>): void;
declare const _default: {
    name: string;
    inject: string[];
    Config: import("@deepseek-ai/schemastery").default<Schemastery.ObjectS<NoInfer<{
        stateDir: import("@deepseek-ai/schemastery").default<string, string, "defined">;
        maxFiles: import("@deepseek-ai/schemastery").default<number, number, "defined">;
        maxFileBytes: import("@deepseek-ai/schemastery").default<number, number, "defined">;
        defaultMode: import("@deepseek-ai/schemastery").default<"deep" | "prompt-only" | "standard", "deep" | "prompt-only" | "standard", "defined">;
        failOnSeverity: import("@deepseek-ai/schemastery").default<"critical" | "high" | "informational" | "low" | "medium" | "off", "critical" | "high" | "informational" | "low" | "medium" | "off", "defined">;
        allowExportOutsideWorkspace: import("@deepseek-ai/schemastery").default<boolean, boolean, "defined">;
        maxScanAgeDays: import("@deepseek-ai/schemastery").default<number, number, "defined">;
        deepWorkers: import("@deepseek-ai/schemastery").default<number, number, "defined">;
        deepMaxDiscoveryRuns: import("@deepseek-ai/schemastery").default<number, number, "defined">;
    }>>, Schemastery.ObjectT<NoInfer<{
        stateDir: import("@deepseek-ai/schemastery").default<string, string, "defined">;
        maxFiles: import("@deepseek-ai/schemastery").default<number, number, "defined">;
        maxFileBytes: import("@deepseek-ai/schemastery").default<number, number, "defined">;
        defaultMode: import("@deepseek-ai/schemastery").default<"deep" | "prompt-only" | "standard", "deep" | "prompt-only" | "standard", "defined">;
        failOnSeverity: import("@deepseek-ai/schemastery").default<"critical" | "high" | "informational" | "low" | "medium" | "off", "critical" | "high" | "informational" | "low" | "medium" | "off", "defined">;
        allowExportOutsideWorkspace: import("@deepseek-ai/schemastery").default<boolean, boolean, "defined">;
        maxScanAgeDays: import("@deepseek-ai/schemastery").default<number, number, "defined">;
        deepWorkers: import("@deepseek-ai/schemastery").default<number, number, "defined">;
        deepMaxDiscoveryRuns: import("@deepseek-ai/schemastery").default<number, number, "defined">;
    }>>, "plain">;
    apply: typeof apply;
};
export default _default;
