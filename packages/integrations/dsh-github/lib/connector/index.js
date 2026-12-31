import { Api, Downloads } from './api.js';
import { actions } from './actions.js';
import { issues } from './issues.js';
import { pulls } from './pulls.js';
import { repos } from './repos.js';
import { search } from './search.js';
const operations = [...repos, ...search, ...issues, ...pulls, ...actions];
export class Connector {
    token;
    lifetime;
    timeout;
    cli;
    files = new Downloads();
    constructor(token, lifetime, timeout, cli) {
        this.token = token;
        this.lifetime = lifetime;
        this.timeout = timeout;
        this.cli = cli;
    }
    #api(signal) {
        const signals = [this.lifetime, AbortSignal.timeout(this.timeout)];
        if (signal)
            signals.push(signal);
        return new Api(this.token, AbortSignal.any(signals), this.files, this.cli);
    }
    async login() {
        const { login } = await this.#api().json('/user');
        if (typeof login !== 'string' || !login)
            throw new Error('GitHub did not identify the connected user');
        return login;
    }
    *tools(readOnly) {
        for (const operation of operations)
            if (!readOnly || !operation.write)
                yield operation;
    }
    definition(name, tool, redact, onError) {
        return {
            name, description: tool.description, parameters: tool.parameters,
            output: {
                schema: { type: 'object', additionalProperties: true },
                render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
            },
            execute: async (args, context) => {
                const api = this.#api(context.signal);
                try {
                    api.signal.throwIfAborted();
                    const result = await tool.run(api, args);
                    api.signal.throwIfAborted();
                    // Emit plain JSON without undefined fields, preserving the structured
                    // result for DSH programs as well as its native text projection.
                    return redact(JSON.parse(JSON.stringify(result)));
                }
                catch (error) {
                    api.signal.throwIfAborted();
                    return onError(error);
                }
            },
        };
    }
    close() { return this.files.close(); }
}
