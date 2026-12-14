import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolDefinition, ToolStep } from '@deepseek-ai/dsh-tools'

export function registerRecoveryTool(ctx: Context, tool: ToolDefinition, available?: (agent: Agent) => boolean): boolean {
  // DSH can accept registrations before any tool root is selected, when get() cannot read one.
  try {
    if (available) {
      const entries = (scope?: object): readonly ToolDefinition[] =>
        !scope || ('session' in scope && available(scope as Agent)) ? [tool] : []
      ctx.tools.include({
        get: (name, scope) => name === tool.name ? entries(scope)[0] : undefined,
        getAll: entries,
      })
    } else ctx.tools.register(tool)
    return true
  } catch (error) {
    if (error instanceof Error) {
      const subject = `tool "${tool.name}"`
      if (error.message.startsWith(`${subject} is already registered`) ||
        (error.name === 'ToolCompositionError' && error.message.startsWith(`${subject} has several definitions`))) return false
    }
    throw error
  }
}

export function currentStepTool(ctx: Context, name: string, step: ToolStep): ToolDefinition | undefined {
  const current = ctx.tools.get(name, step.agent)
  return current && step.declares(current) ? current : undefined
}
