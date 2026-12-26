import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let koffi;
export function getKoffi() {
    if (koffi)
        return koffi;
    try {
        // Load the platform prebuild directly. The koffi wrapper's install script
        // is rejected by pnpm's default dependency-build policy in a DSH profile.
        const name = `@koromix/koffi-${process.platform}-${process.arch}`;
        const expected = require('../package.json').optionalDependencies?.[name];
        if (!expected)
            throw new Error('undeclared native filesystem module');
        const native = require(name);
        if (native.version !== expected || typeof native.load !== 'function' || typeof native.errno !== 'function') {
            throw new Error('incompatible native filesystem module');
        }
        return koffi = native;
    }
    catch (error) {
        throw new Error('codex-security: secure file access requires native filesystem support for this platform', { cause: error });
    }
}
let rawOpenAt;
export function openAt(parent, name, flags, mode = 0) {
    rawOpenAt ??= getKoffi().load(null).func('int openat(int, const char *, int, ...)');
    return rawOpenAt(parent, name, flags, 'unsigned int', mode);
}
let windows;
export function windowsFunctions() {
    if (windows)
        return windows;
    const kernel = getKoffi().load('kernel32.dll');
    return windows = {
        create: kernel.func('void * __stdcall CreateFileW(const char16_t *, uint32_t, uint32_t, void *, uint32_t, uint32_t, void *)'),
        attributes: kernel.func('uint32_t __stdcall GetFileAttributesW(const char16_t *)'),
        close: kernel.func('int __stdcall CloseHandle(void *)'),
        lastError: kernel.func('uint32_t __stdcall GetLastError(void)'),
        mutex: kernel.func('void * __stdcall CreateMutexW(void *, int, const char16_t *)'),
        wait: kernel.func('uint32_t __stdcall WaitForSingleObject(void *, uint32_t)'),
        release: kernel.func('int __stdcall ReleaseMutex(void *)'),
        read: kernel.func('int __stdcall ReadFile(void *, void *, uint32_t, _Out_ uint32_t *, void *)'),
        write: kernel.func('int __stdcall WriteFile(void *, const void *, uint32_t, _Out_ uint32_t *, void *)'),
    };
}
export function invalidHandle(value) { return !value || value === -1n || value === 0xffffffffffffffffn || value === 0xffffffffn; }
