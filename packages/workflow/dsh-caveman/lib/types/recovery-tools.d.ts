import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ToolDefinition, ToolStep } from '@deepseek-ai/dsh-tools';
export declare function registerRecoveryTool(ctx: Context, tool: ToolDefinition, available?: (agent: Agent) => boolean): boolean;
export declare function currentStepTool(ctx: Context, name: string, step: ToolStep): ToolDefinition | undefined;
