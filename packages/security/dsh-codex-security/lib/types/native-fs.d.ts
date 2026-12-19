interface KoffiApi {
    version: string;
    load(name: string | null): {
        func(signature: string): unknown;
    };
    errno(): number;
}
export declare function getKoffi(): KoffiApi;
export declare function openAt(parent: number, name: string, flags: number, mode?: number): number;
export interface WindowsFunctions {
    create(path: string, access: number, share: number, security: null, disposition: number, flags: number, template: null): bigint;
    attributes(path: string): number;
    close(handle: bigint): number;
    lastError(): number;
    mutex(security: null, owner: number, name: string): bigint;
    wait(handle: bigint, milliseconds: number): number;
    release(handle: bigint): number;
    read(handle: bigint, buffer: Buffer, size: number, read: number[], overlapped: null): number;
    write(handle: bigint, data: Buffer, size: number, written: number[], overlapped: null): number;
}
export declare function windowsFunctions(): WindowsFunctions;
export declare function invalidHandle(value: bigint): boolean;
export {};
