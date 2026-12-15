"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { TextDecoder } = require("node:util");

const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const UNSAFE_OPEN_ENV = "SECURITY_AUDIT_UNSAFE_OPEN";
const OPT_IN = `--unsafe-open (${UNSAFE_OPEN_ENV}=1)`;
const UNSAFE_CHARACTER = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;
let warnedWeakOpen = false;

class SafeInputError extends Error {}

function hasFlag(value) {
  return Number.isInteger(value) && value !== 0;
}

function isLinkError(error) {
  return Boolean(error) && (error.code === "ELOOP" || error.code === "EMLINK");
}

function quote(value) {
  return JSON.stringify(String(value)).replace(UNSAFE_CHARACTER, (character) => {
    const codePoint = character.codePointAt(0);
    return codePoint <= 0xffff
      ? `\\u${codePoint.toString(16).padStart(4, "0")}`
      : `\\u{${codePoint.toString(16)}}`;
  });
}

function symlinkRefusal(label) {
  return new SafeInputError(`${label} must not be a symlink; use ${OPT_IN} to read its target at your own risk`);
}

function followLink(file, label, warn = (message) => process.stderr.write(`${message}\n`)) {
  const target = fs.realpathSync(file);
  warn(`warning: ${label} is a symlink; ${OPT_IN} is set, so the validator reads its target ${quote(target)}`);
  return target;
}

function normalizeOptions(options) {
  if (typeof options === "boolean") return { unsafeOpen: options, label: "input" };
  const selected = options && typeof options === "object" ? options : {};
  return {
    unsafeOpen: selected.unsafeOpen === true || process.env[UNSAFE_OPEN_ENV] === "1",
    label: typeof selected.label === "string" && selected.label.length > 0 ? selected.label : "input",
  };
}

function openNoFollow(file, label, unsafeOpen, followed) {
  const flags = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;
  let descriptor;
  try {
    descriptor = fs.openSync(file, flags);
  } catch (error) {
    if (!isLinkError(error)) throw error;
    if (!unsafeOpen || followed) throw symlinkRefusal(label);
    return openNoFollow(followLink(file, label), label, unsafeOpen, true);
  }
  let stat;
  try {
    stat = fs.fstatSync(descriptor, { bigint: true });
  } catch (error) {
    try { fs.closeSync(descriptor); } catch { /* the refusal matters more */ }
    throw error;
  }
  if (!stat.isFile()) {
    try { fs.closeSync(descriptor); } catch { /* the refusal matters more */ }
    throw new SafeInputError(`${label} must be a regular file`);
  }
  return descriptor;
}

// Weaker lstat/open/fstat identity check, used only when O_NOFOLLOW or
// O_NONBLOCK is unavailable and the user explicitly opted in.
function openWithIdentityCheck(file, label, unsafeOpen, followed) {
  const resolved = path.resolve(file);
  if (resolved.startsWith("\\\\")) {
    throw new SafeInputError(`${label} must not be a device, UNC, or \\\\?\\ path`);
  }
  const before = fs.lstatSync(resolved, { bigint: true });
  if (before.isSymbolicLink()) {
    if (!unsafeOpen || followed) throw symlinkRefusal(label);
    return openWithIdentityCheck(followLink(resolved, label), label, unsafeOpen, true);
  }
  if (!before.isFile()) throw new SafeInputError(`${label} must be a regular file`);
  if (before.ino === 0n) {
    throw new SafeInputError(`${label} is on a file system that reports no file ID, so the validator cannot check that it did not change`);
  }
  const nonBlock = fs.constants.O_NONBLOCK;
  const descriptor = fs.openSync(resolved, fs.constants.O_RDONLY | (hasFlag(nonBlock) ? nonBlock : 0));
  let after;
  let again;
  try {
    after = fs.fstatSync(descriptor, { bigint: true });
    again = fs.lstatSync(resolved, { bigint: true });
  } catch (error) {
    try { fs.closeSync(descriptor); } catch { /* the refusal matters more */ }
    throw error;
  }
  const same = (stat) => stat.dev === before.dev && stat.ino === before.ino && stat.birthtimeNs === before.birthtimeNs;
  if (!after.isFile() || !again.isFile() || !same(after) || !same(again)) {
    try { fs.closeSync(descriptor); } catch { /* the refusal matters more */ }
    throw new SafeInputError(`${label} changed while it was opened`);
  }
  return descriptor;
}

function openSafe(file, label, unsafeOpen) {
  const hasNoFollow = hasFlag(fs.constants.O_NOFOLLOW);
  const hasNonBlock = hasFlag(fs.constants.O_NONBLOCK);
  if (hasNoFollow && hasNonBlock) return openNoFollow(file, label, unsafeOpen, false);
  const reason = hasNoFollow
    ? "this platform cannot open files without blocking on a FIFO (no O_NONBLOCK)"
    : "this platform cannot open files without following links (no O_NOFOLLOW)";
  if (!unsafeOpen) {
    throw new SafeInputError(`${label}: ${reason}. Run in Docker or WSL2, or pass ${OPT_IN} to use a weaker check at your own risk.`);
  }
  if (!warnedWeakOpen) {
    warnedWeakOpen = true;
    process.stderr.write(`warning: ${OPT_IN} is set and ${reason}; the validator uses a weaker lstat and fstat check\n`);
  }
  return openWithIdentityCheck(file, label, unsafeOpen, false);
}

function windowsInput(file, label, unsafeOpen) {
  if (unsafeOpen) {
    let stat = null;
    try { stat = fs.lstatSync(file); } catch { /* let the native reader report the refusal */ }
    if (stat && stat.isSymbolicLink()) file = followLink(file, label);
  }
  try {
    return { reader: require("./windows-safe-input.cjs"), file };
  } catch (error) {
    if (error && error.code === "DSH_SAFE_INPUT") throw new SafeInputError(error.message);
    throw error;
  }
}

function readFileWithinLimit(file, limit, options) {
  const { unsafeOpen, label } = normalizeOptions(options);
  if (process.platform === "win32") {
    const native = windowsInput(file, label, unsafeOpen);
    try {
      return native.reader.readFileWithinLimit(native.file, limit, label);
    } catch (error) {
      if (error && error.code === "DSH_SAFE_INPUT") throw new SafeInputError(error.message);
      throw error;
    }
  }
  const descriptor = openSafe(file, label, unsafeOpen);
  try {
    const stat = fs.fstatSync(descriptor);
    if (!stat.isFile()) throw new SafeInputError(`${label} must be a regular file`);
    if (stat.size > limit) throw new SafeInputError(`${label} exceeds ${limit} byte limit`);

    // Use the size of the opened file as a hint. Reserve a byte to detect EOF
    // without a second allocation when the size is unchanged.
    let buffer = Buffer.allocUnsafe(stat.size + 1);
    let bytesRead = 0;
    while (true) {
      const count = fs.readSync(descriptor, buffer, bytesRead, buffer.length - bytesRead, null);
      if (count === 0) break;
      bytesRead += count;
      if (bytesRead > limit) throw new SafeInputError(`${label} exceeds ${limit} byte limit`);
      if (bytesRead === buffer.length) {
        const grown = Buffer.allocUnsafe(Math.min(limit + 1, Math.max(buffer.length * 2, 64 * 1024)));
        buffer.copy(grown, 0, 0, bytesRead);
        buffer = grown;
      }
    }
    try {
      return UTF8_DECODER.decode(buffer.subarray(0, bytesRead));
    } catch {
      throw new SafeInputError(`${label} is not valid UTF-8`);
    }
  } finally {
    fs.closeSync(descriptor);
  }
}

function countLinesWithinLimit(file, limit, options) {
  const { unsafeOpen, label } = normalizeOptions(options);
  if (process.platform === "win32") {
    const native = windowsInput(file, label, unsafeOpen);
    try {
      return native.reader.countLinesWithinLimit(native.file, limit, label);
    } catch (error) {
      if (error && error.code === "DSH_SAFE_INPUT") throw new SafeInputError(error.message);
      throw error;
    }
  }
  const descriptor = openSafe(file, label, unsafeOpen);
  try {
    const stat = fs.fstatSync(descriptor);
    if (!stat.isFile()) throw new SafeInputError(`${label} must be a regular file`);
    if (stat.size > limit) throw new SafeInputError(`${label} exceeds ${limit} byte limit`);
    const buffer = Buffer.allocUnsafe(64 * 1024);
    let bytesRead = 0;
    let lines = 0;
    let lastByte = 0x0a;
    while (true) {
      const count = fs.readSync(descriptor, buffer, 0, buffer.length, null);
      if (count === 0) break;
      bytesRead += count;
      if (bytesRead > limit) throw new SafeInputError(`${label} exceeds ${limit} byte limit`);
      for (let index = 0; index < count; index++) {
        const byte = buffer[index];
        if (byte === 0x0d || (byte === 0x0a && lastByte !== 0x0d)) lines++;
        lastByte = byte;
      }
    }
    return lastByte === 0x0a || lastByte === 0x0d ? lines : lines + 1;
  } finally {
    fs.closeSync(descriptor);
  }
}

module.exports = { SafeInputError, readFileWithinLimit, countLinesWithinLimit };
