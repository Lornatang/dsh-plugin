import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Config } from '../lib/config.js'

test('defaults to GitHub default toolsets plus actions', () => {
  const config = Config({})
  assert.equal(config.toolsets, 'context,repos,issues,pull_requests,users,actions')
})
