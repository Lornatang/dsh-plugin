'use strict'

const path = require('node:path')

class SafeWindowsInputError extends Error {
  constructor(message) {
    super(message)
    this.code = 'DSH_SAFE_INPUT'
  }
}

function fail(message) { throw new SafeWindowsInputError(message) }

function loadWindowsApi() {
  try {
    const name = `@koromix/koffi-win32-${process.arch}`
    const expected = require('../../package.json').optionalDependencies?.[name]
    if (!expected) throw new Error('undeclared native binding')
    const native = require(name)
    if (native.version !== expected || typeof native.load !== 'function') throw new Error('incompatible native binding')
    const kernel = native.load('kernel32.dll')
    return {
      create: kernel.func('void * __stdcall CreateFileW(const char16_t *, uint32_t, uint32_t, void *, uint32_t, uint32_t, void *)'),
      close: kernel.func('int __stdcall CloseHandle(void *)'),
      type: kernel.func('uint32_t __stdcall GetFileType(void *)'),
      drive: kernel.func('uint32_t __stdcall GetDriveTypeW(const char16_t *)'),
      query: kernel.func('uint32_t __stdcall QueryDosDeviceW(const char16_t *, _Out_ void *, uint32_t)'),
      finalPath: kernel.func('uint32_t __stdcall GetFinalPathNameByHandleW(void *, _Out_ void *, uint32_t, uint32_t)'),
      info: kernel.func('int __stdcall GetFileInformationByHandleEx(void *, int, _Out_ void *, uint32_t)'),
      size: kernel.func('int __stdcall GetFileSizeEx(void *, _Out_ void *)'),
      read: kernel.func('int __stdcall ReadFile(void *, _Out_ void *, uint32_t, _Out_ uint32_t *, void *)'),
    }
  } catch {
    fail('native Windows input protection is unavailable')
  }
}

function localPath(value, label) {
  if (typeof value !== 'string' || !value || value.includes('\0') || /^[\\/]{2}/u.test(value)) {
    fail(`${label} path must be a local regular file`)
  }
  const absolute = path.resolve(value)
  const parsed = path.parse(absolute)
  if (!/^[a-z]:\\$/iu.test(parsed.root)) fail(`${label} path must be a local regular file`)
  const parts = absolute.slice(parsed.root.length).split('\\').filter(Boolean)
  if (!parts.length || parts.some(part => part.includes(':') || /[. ]$/u.test(part) ||
      /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(part))) {
    fail(`${label} path contains a device name or unsupported component`)
  }
  return { root: parsed.root, parts }
}

function invalidHandle(handle) {
  return !handle || handle === -1n || handle === 0xffffffffffffffffn || handle === 0xffffffffn
}

function withPinnedFile(file, limit, label, consume) {
  if (!Number.isSafeInteger(limit) || limit < 0) fail('invalid input size limit')
  const parsed = localPath(file, label)
  const native = loadWindowsApi()
  const driveType = native.drive(parsed.root)
  if (![2, 3, 5, 6].includes(driveType)) fail(`${label} path must be on a local drive`)
  const targetBuffer = Buffer.alloc(65536)
  const targetLength = native.query(parsed.root.slice(0, 2), targetBuffer, targetBuffer.length / 2)
  if (!targetLength || targetLength > targetBuffer.length / 2) fail(`${label} path must be on a direct local drive`)
  const device = targetBuffer.toString('utf16le', 0, targetLength * 2).split('\0')[0]
  if (!/^\\Device\\[^\\]+$/iu.test(device)) fail(`${label} path must be on a direct local drive`)
  const handles = []

  function open(target, directory) {
    const access = directory ? 0x80 : 0x80000000
    const share = 1
    // Open reparse points themselves rather than following them; backup semantics
    // let the leaf open as a directory so it can be rejected as a non-file.
    const flags = 0x02200000 | (directory ? 0 : 0x80)
    const handle = native.create(path.toNamespacedPath(target), access, share, null, 3, flags, null)
    if (invalidHandle(handle)) fail(`${label} could not be opened safely`)
    handles.push(handle)
    if (native.type(handle) !== 1) fail(`${label} must be a regular disk file`)
    const attributes = Buffer.alloc(8)
    if (!native.info(handle, 9, attributes, attributes.length)) fail(`${label} attributes could not be read safely`)
    const bits = attributes.readUInt32LE(0)
    if (bits & 0x400) {
      if (directory) fail(`${label} path must not contain a symlink or reparse point`)
      fail(`${label} must not be a symlink; use --unsafe-open (SECURITY_AUDIT_UNSAFE_OPEN=1) to read its target at your own risk`)
    }
    if (directory ? !(bits & 0x10) : !!(bits & 0x10)) fail(`${label} must be a regular file`)
    return handle
  }

  try {
    const root = open(parsed.root, true)
    const nameBuffer = Buffer.alloc(65536)
    const nameLength = native.finalPath(root, nameBuffer, nameBuffer.length / 2, 1)
    if (!nameLength || nameLength >= nameBuffer.length / 2) fail(`${label} path must be on a direct local drive`)
    let current = nameBuffer.toString('utf16le', 0, nameLength * 2)
    if (!/^\\\\\?\\Volume\{[0-9a-f-]+\}\\?$/iu.test(current)) fail(`${label} path must be on a direct local drive`)
    if (!current.endsWith('\\')) current += '\\'
    for (const part of parsed.parts.slice(0, -1)) {
      current = path.join(current, part)
      open(current, true)
    }
    const handle = open(path.join(current, parsed.parts.at(-1)), false)
    const size = Buffer.alloc(8)
    if (!native.size(handle, size)) fail(`${label} size could not be read safely`)
    if (size.readBigInt64LE(0) < 0n) fail(`${label} size could not be read safely`)
    if (size.readBigInt64LE(0) > BigInt(limit)) fail(`${label} exceeds ${limit} byte limit`)
    return consume({ handle, native, limit, label, expected: Number(size.readBigInt64LE(0)) })
  } finally {
    for (const handle of handles.reverse()) native.close(handle)
  }
}

/** Read a local regular file through pinned Windows handles, without following reparse points. */
function readFileWithinLimit(file, limit, label = 'input') {
  return withPinnedFile(file, limit, label, ({ handle, native, limit, label, expected }) => {
    let data = Buffer.allocUnsafe(Math.min(limit, expected) + 1)
    const count = [0]
    let total = 0
    while (true) {
      if (total === data.length) {
        if (total > limit) fail(`${label} exceeds ${limit} byte limit`)
        const grown = Buffer.allocUnsafe(Math.min(limit + 1, data.length * 2))
        data.copy(grown, 0, 0, total)
        data = grown
      }
      const view = data.subarray(total)
      if (!native.read(handle, view, view.length, count, null)) fail(`${label} could not be read safely`)
      const bytes = count[0]
      if (!Number.isInteger(bytes) || bytes < 0 || bytes > view.length) fail(`${label} could not be read safely`)
      if (bytes === 0) break
      total += bytes
      if (total > limit) fail(`${label} exceeds ${limit} byte limit`)
    }
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data.subarray(0, total))
    } catch {
      fail(`${label} is not valid UTF-8`)
    }
  })
}

/** Count line endings in a bounded local regular file through pinned Windows handles. */
function countLinesWithinLimit(file, limit, label = 'input') {
  return withPinnedFile(file, limit, label, ({ handle, native, limit, label }) => {
    const buffer = Buffer.allocUnsafe(64 * 1024)
    const count = [0]
    let total = 0
    let lines = 0
    let lastByte = 0x0a
    while (true) {
      if (!native.read(handle, buffer, buffer.length, count, null)) fail(`${label} could not be read safely`)
      const bytes = count[0]
      if (!Number.isInteger(bytes) || bytes < 0 || bytes > buffer.length) fail(`${label} could not be read safely`)
      if (bytes === 0) break
      total += bytes
      if (total > limit) fail(`${label} exceeds ${limit} byte limit`)
      for (let index = 0; index < bytes; index++) {
        const byte = buffer[index]
        if (byte === 0x0d || (byte === 0x0a && lastByte !== 0x0d)) lines++
        lastByte = byte
      }
    }
    return lastByte === 0x0a || lastByte === 0x0d ? lines : lines + 1
  })
}

module.exports = { readFileWithinLimit, countLinesWithinLimit }
