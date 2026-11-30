import type { Context } from '@deepseek-ai/cordis';
import type { ToolDefinition, ToolRegistrationOptions } from '@deepseek-ai/dsh-tools';
export declare function registerRecoveryTool(ctx: Context, tool: ToolDefinition, options?: ToolRegistrationOptions): boolean;
