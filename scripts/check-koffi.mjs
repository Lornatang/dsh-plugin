import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Check every target before running tests, even on runners that install just one prebuild.
const { optionalDependencies } = JSON.parse(readFileSync('package.json', 'utf8'))
const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const pins = Object.entries(optionalDependencies).filter(([name]) => name.startsWith('@koromix/koffi-'))
assert.ok(pins.length, 'missing Koffi platform packages')
const [first, version] = pins[0]
assert.match(version, /^\d+\.\d+\.\d+$/, 'Koffi requires an exact version')
for (const [name, pin] of pins) {
  assert.equal(pin, version, `inconsistent platform versions for ${first} and ${name}`)
  assert.equal(packages[''].optionalDependencies[name], pin, `stale lockfile pin for ${name}`)
  const locked = packages[`node_modules/${name}`]
  assert.equal(locked?.version, pin, `incorrect locked version for ${name}`)
  assert.equal(locked.optional, true, `${name} must remain optional`)
}
