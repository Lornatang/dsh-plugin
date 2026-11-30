import assert from 'node:assert/strict'
import test from 'node:test'
import { registerCompression } from '../lib/compression.js'
import { registerMemoryRecovery } from '../lib/memory.js'

for (const [name, install] of [
  ['caveman_retrieve', ctx => registerCompression(ctx, 'http://127.0.0.1:1')],
  ['cavemem_recover', ctx => registerMemoryRecovery(ctx, 'unused-cavemem')],
]) {
  test(`${name} registers before DSH selects a tool root`, t => {
    const registrations = new Map()
    const warnings = []
    const ctx = {
      tools: {
        get() { throw new Error('The selected tool registry is unavailable') },
        register(tool) {
          if (registrations.has(tool.name)) throw new Error(`tool "${tool.name}" is already registered in this scope`)
          registrations.set(tool.name, tool)
        },
      },
      logger: { warn: message => warnings.push(message) },
      effect: setup => t.after(setup()),
      on() {},
    }

    install(ctx)
    const registered = registrations.get(name)
    assert.equal(registered?.name, name)
    install(ctx)
    assert.equal(registrations.get(name), registered)
    assert.equal(warnings.length, name === 'caveman_retrieve' ? 1 : 0)

    const failure = new TypeError('tool schema rejected')
    ctx.tools.register = () => { throw failure }
    assert.throws(() => install(ctx), error => error === failure)
  })
}
