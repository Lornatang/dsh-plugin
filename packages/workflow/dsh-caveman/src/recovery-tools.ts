import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition, ToolRegistrationOptions } from '@deepseek-ai/dsh-tools'

export function registerRecoveryTool(ctx: Context, tool: ToolDefinition, options?: ToolRegistrationOptions): boolean {
  // DSH can accept registrations before any tool root is selected, when get() cannot read one.
  try {
    ctx.tools.register(tool, options)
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
