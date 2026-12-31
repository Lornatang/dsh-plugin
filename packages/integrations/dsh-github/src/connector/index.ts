import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { Api, Downloads, type Token } from './api.js'
import { actions } from './actions.js'
import { issues } from './issues.js'
import { pulls } from './pulls.js'
import { repos } from './repos.js'
import { search } from './search.js'
import type { Operation } from './tools.js'

const operations = [...repos, ...search, ...issues, ...pulls, ...actions]

export class Connector {
  readonly files = new Downloads()
  constructor(private readonly token: Token, private readonly lifetime: AbortSignal, private readonly timeout: number, private readonly cli: boolean) {}

  #api(signal?: AbortSignal) {
    const signals = [this.lifetime, AbortSignal.timeout(this.timeout)]
    if (signal) signals.push(signal)
    return new Api(this.token, AbortSignal.any(signals), this.files, this.cli)
  }

  async login(): Promise<string> {
    const { login } = await this.#api().json('/user')
    if (typeof login !== 'string' || !login) throw new Error('GitHub did not identify the connected user')
    return login
  }

  *tools(readOnly: boolean) {
    for (const operation of operations) if (!readOnly || !operation.write) yield operation
  }

  definition(name: string, tool: Operation, redact: (value: unknown) => unknown, onError: (e: unknown) => never): ToolDefinition {
    return {
      name, description: tool.description, parameters: tool.parameters,
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      execute: async (args, context) => {
        const api = this.#api(context.signal)
        try {
          api.signal.throwIfAborted()
          const result = await tool.run(api, args)
          api.signal.throwIfAborted()
          // Emit plain JSON without undefined fields, preserving the structured
          // result for DSH programs as well as its native text projection.
          return redact(JSON.parse(JSON.stringify(result)))
        } catch (error) {
          api.signal.throwIfAborted()
          return onError(error)
        }
      },
    }
  }

  close() { return this.files.close() }
}
