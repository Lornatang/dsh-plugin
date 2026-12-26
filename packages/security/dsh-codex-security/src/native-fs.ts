import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
interface KoffiApi { version: string; load(name: string | null): { func(signature: string): unknown }; errno(): number }
let koffi: KoffiApi | undefined
export function getKoffi(): KoffiApi {
  if (koffi) return koffi
  try {
    // Load the platform prebuild directly. The koffi wrapper's install script
    // is rejected by pnpm's default dependency-build policy in a DSH profile.
    const name = `@koromix/koffi-${process.platform}-${process.arch}`
    const expected: string | undefined = require('../package.json').optionalDependencies?.[name]
    if (!expected) throw new Error('undeclared native filesystem module')
    const native = require(name) as KoffiApi
    if (native.version !== expected || typeof native.load !== 'function' || typeof native.errno !== 'function') {
      throw new Error('incompatible native filesystem module')
    }
    return koffi = native
  } catch (error) {
    throw new Error('codex-security: secure file access requires native filesystem support for this platform', { cause: error })
  }
}

// Cache the function bindings, never a file handle or a directory identity.
// Darwin ARM64 passes the variadic mode argument using a distinct ABI.
type RawOpenAt = (parent: number, name: string, flags: number, type: string, mode: number) => number
let rawOpenAt: RawOpenAt | undefined
export function openAt(parent: number, name: string, flags: number, mode = 0): number {
  rawOpenAt ??= getKoffi().load(null).func('int openat(int, const char *, int, ...)') as RawOpenAt
  return rawOpenAt(parent, name, flags, 'unsigned int', mode)
}

export interface WindowsFunctions {
  create(path: string, access: number, share: number, security: null, disposition: number, flags: number, template: null): bigint
  attributes(path: string): number
  close(handle: bigint): number
  lastError(): number
  mutex(security: null, owner: number, name: string): bigint
  wait(handle: bigint, milliseconds: number): number
  release(handle: bigint): number
  read(handle: bigint, buffer: Buffer, size: number, read: number[], overlapped: null): number
  write(handle: bigint, data: Buffer, size: number, written: number[], overlapped: null): number
}

let windows: WindowsFunctions | undefined
export function windowsFunctions(): WindowsFunctions {
  if (windows) return windows
  const kernel = getKoffi().load('kernel32.dll')
  return windows = {
    create: kernel.func('void * __stdcall CreateFileW(const char16_t *, uint32_t, uint32_t, void *, uint32_t, uint32_t, void *)') as WindowsFunctions['create'],
    attributes: kernel.func('uint32_t __stdcall GetFileAttributesW(const char16_t *)') as WindowsFunctions['attributes'],
    close: kernel.func('int __stdcall CloseHandle(void *)') as WindowsFunctions['close'],
    lastError: kernel.func('uint32_t __stdcall GetLastError(void)') as WindowsFunctions['lastError'],
    mutex: kernel.func('void * __stdcall CreateMutexW(void *, int, const char16_t *)') as WindowsFunctions['mutex'],
    wait: kernel.func('uint32_t __stdcall WaitForSingleObject(void *, uint32_t)') as WindowsFunctions['wait'],
    release: kernel.func('int __stdcall ReleaseMutex(void *)') as WindowsFunctions['release'],
    read: kernel.func('int __stdcall ReadFile(void *, void *, uint32_t, _Out_ uint32_t *, void *)') as WindowsFunctions['read'],
    write: kernel.func('int __stdcall WriteFile(void *, const void *, uint32_t, _Out_ uint32_t *, void *)') as WindowsFunctions['write'],
  }
}

export function invalidHandle(value: bigint): boolean { return !value || value === -1n || value === 0xffffffffffffffffn || value === 0xffffffffn }
