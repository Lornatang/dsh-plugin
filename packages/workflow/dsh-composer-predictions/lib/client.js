window.__ModuleLoader__.load({id:"@lornatang/dsh-composer-predictions",factory:(require)=>{
var module={exports:{}};var exports=module.exports;
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(index_exports);
var React = __toESM(require("react"), 1);

// src/shared.ts
var predictionPath = "/plugins/composer-predictions";
function predictionKey(event, mobile) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  if (event.key === "Escape") return "dismiss";
  if (event.key === (mobile ? " " : "Tab")) return "accept";
}

// src/client/preferences.ts
var import_react = require("react");
var enabledKey = "dsh-composer-predictions:enabled";
var tabHintKey = "dsh-composer-predictions:tab-hint-seen";
var listeners = /* @__PURE__ */ new Set();
function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
var enabled = read(enabledKey) !== "false";
var tabHintSeen = read(tabHintKey) === "true";
function notify() {
  for (const listener of listeners) listener();
}
function subscribe(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function syncPreference(event) {
  if (event.key !== enabledKey && event.key !== tabHintKey && event.key !== null) return;
  enabled = read(enabledKey) !== "false";
  tabHintSeen = read(tabHintKey) === "true";
  notify();
}
function save(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
  }
  notify();
}
function setEnabled(value) {
  enabled = value;
  save(enabledKey, value);
}
function dismissTabHint() {
  if (tabHintSeen) return;
  tabHintSeen = true;
  save(tabHintKey, true);
}
function useEnabled() {
  return (0, import_react.useSyncExternalStore)(subscribe, () => enabled);
}
function useTabHintSeen() {
  return (0, import_react.useSyncExternalStore)(subscribe, () => tabHintSeen);
}

// src/client/styles.ts
var styles = `
  [data-composer-card]:has([data-dsh-composer-prediction]) [data-composer-placeholder] { visibility: hidden; }
  [data-composer-card]:has([data-composer-input][data-composer-composing]) [data-dsh-composer-prediction] { visibility: hidden; }
  [data-dsh-composer-prediction] {
    position: absolute;
    top: 11px;
    left: 14px;
    right: 12px;
    z-index: 1;
    display: flex;
    align-items: baseline;
    gap: 8px;
    pointer-events: none;
    color: var(--dsw-alias-label-secondary, GrayText);
  }
  [data-dsh-composer-prediction] > span {
    color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary, GrayText));
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  [data-dsh-composer-prediction] > button {
    flex-shrink: 0;
    pointer-events: auto;
    cursor: pointer;
    color: inherit;
    background: transparent;
    border: 1px solid color-mix(in srgb, currentColor 40%, transparent);
    border-radius: 4px;
    padding: 0 5px;
    font: inherit;
    font-size: 0.75em;
  }
  [data-dsh-prediction-switch] {
    box-sizing: border-box;
    position: relative;
    flex: 0 0 auto;
    width: 36px;
    height: 20px;
    padding: 2px;
    border: 0;
    border-radius: 999px;
    corner-shape: round;
    background: var(--dsw-alias-border-l3);
    cursor: pointer;
  }
  [data-dsh-prediction-switch][aria-checked="true"] { background: var(--dsw-alias-brand-primary); }
  [data-dsh-prediction-switch]:disabled { cursor: default; opacity: 0.5; }
  [data-dsh-prediction-switch]:focus-visible {
    outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
    outline-offset: 2px;
  }
  [data-dsh-prediction-switch] > span {
    display: block;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    corner-shape: round;
    background: var(--dsw-alias-label-primary-foreground);
    transition: transform 120ms ease;
  }
  [data-dsh-prediction-switch][aria-checked="false"] > span { background: var(--dsw-alias-switch-thumb); }
  [data-dsh-prediction-switch][aria-checked="true"] > span { transform: translateX(16px); }
  [data-dsh-prediction-setting] {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 24px;
    padding-block: 16px;
    font-size: 14px;
    line-height: 20px;
  }
  [data-dsh-prediction-setting] > div > [id] {
    margin-top: 4px;
    color: var(--dsw-alias-label-secondary, GrayText);
    font-size: 12px;
    line-height: 18px;
  }
`;

// src/client/index.tsx
var name = "@lornatang/dsh-composer-predictions";
var inject = ["slots", "locale"];
var ns = "composerPredictions";
var en = {
  toggle: "Show predictions",
  description: "Suggest your next message after a reply.",
  accept: "Insert suggested draft",
  suggestion: "Suggested next message",
  space: "Space"
};
var zh = {
  toggle: "\u663E\u793A\u9884\u6D4B",
  description: "\u56DE\u590D\u7ED3\u675F\u540E\uFF0C\u4E3A\u4F60\u7684\u4E0B\u4E00\u6761\u6D88\u606F\u63D0\u4F9B\u5EFA\u8BAE\u3002",
  accept: "\u63D2\u5165\u5EFA\u8BAE\u8349\u7A3F",
  suggestion: "\u4E0B\u4E00\u6761\u6D88\u606F\u5EFA\u8BAE",
  space: "\u7A7A\u683C"
};
var dismissed = /* @__PURE__ */ new Map();
function dismiss(sessionId, turnSeq) {
  dismissed.delete(sessionId);
  dismissed.set(sessionId, turnSeq);
  if (dismissed.size > 128) dismissed.delete(dismissed.keys().next().value);
}
function canInsert(input) {
  return input.phase === "plain" && input.draft === "" && !input.attachmentIds.length && !input.queue.length;
}
async function fetchPrediction(sessionId, signal) {
  const url = predictionPath + "?" + new URLSearchParams({ session: sessionId });
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, signal });
  if (!response.ok) return null;
  const { suggestion } = await response.json();
  return suggestion && Number.isSafeInteger(suggestion.turnSeq) && typeof suggestion.text === "string" ? suggestion : null;
}
function Overlay({ sessionId, useSession, useInput, inputActions, useMobile, t }) {
  const enabled2 = useEnabled();
  const mobile = useMobile();
  const showShortcutHint = !useTabHintSeen() || mobile;
  const ready = useSession((session) => session.openState === "open" && !session.running && !session.blank && !session.removed && !session.subagent && !session.pendingSubmissions.length && !session.awaitingFirstTurn);
  const input = useInput((value) => value);
  const latest = React.useRef(input);
  const marker = React.useRef(null);
  const [candidate, setCandidate] = React.useState(null);
  const request = React.useRef(null);
  React.useLayoutEffect(() => {
    latest.current = input;
    if (!canInsert(input)) request.current?.abort();
    if (candidate?.sessionId !== sessionId) return;
    if (candidate.accepted) {
      if (input.phase === "sending" || input.phase === "submitting" || input.queue.length) setCandidate(null);
    } else if (!canInsert(input) || input.draftRev !== candidate.draftRev) {
      dismiss(sessionId, candidate.turnSeq);
      setCandidate(null);
    }
  }, [candidate, input, sessionId]);
  React.useEffect(() => {
    setCandidate(null);
    if (!enabled2 || !ready || !canInsert(latest.current)) return;
    const controller = new AbortController();
    request.current = controller;
    const { draftRev } = latest.current;
    void fetchPrediction(sessionId, controller.signal).then((prediction) => {
      if (!prediction || controller.signal.aborted || dismissed.get(sessionId) === prediction.turnSeq) return;
      if (latest.current.draftRev !== draftRev || !canInsert(latest.current)) {
        dismiss(sessionId, prediction.turnSeq);
        return;
      }
      setCandidate({ ...prediction, sessionId, draftRev, accepted: false });
    }).catch(() => {
    });
    return () => {
      controller.abort();
      if (request.current === controller) request.current = null;
    };
  }, [enabled2, ready, sessionId]);
  const visible = enabled2 && ready && canInsert(input) && candidate?.sessionId === sessionId && (candidate.accepted || input.draftRev === candidate.draftRev) ? candidate : null;
  const accept = React.useCallback(() => {
    if (!visible || !canInsert(latest.current)) return false;
    const span = inputActions.captureInsertion();
    if (span.draftRev !== input.draftRev || !inputActions.insertText(visible.text, span)) return false;
    dismiss(sessionId, visible.turnSeq);
    if (!visible.accepted) setCandidate({ ...visible, accepted: true });
    return true;
  }, [input.draftRev, inputActions, sessionId, visible]);
  React.useLayoutEffect(() => {
    if (!visible || !marker.current) return;
    const card = marker.current.closest("[data-composer-card]");
    const editor = card?.querySelector("[data-composer-input]");
    if (!editor?.isContentEditable) return;
    const keydown = (event) => {
      const action = predictionKey(event, mobile);
      if (action === "dismiss") {
        dismiss(sessionId, visible.turnSeq);
        setCandidate(null);
      } else {
        if (action !== "accept" || !accept()) return;
        if (!mobile) dismissTabHint();
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const beforeInput = (event) => {
      if (!event.defaultPrevented && !event.isComposing && event.cancelable && event.inputType === "insertText" && mobile && event.data === " " && accept()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    editor.addEventListener("keydown", keydown, true);
    editor.addEventListener("beforeinput", beforeInput, true);
    return () => {
      editor.removeEventListener("keydown", keydown, true);
      editor.removeEventListener("beforeinput", beforeInput, true);
    };
  }, [accept, mobile, sessionId, visible]);
  return visible ? /* @__PURE__ */ React.createElement("div", { ref: marker, "data-dsh-composer-prediction": true }, /* @__PURE__ */ React.createElement("span", { "aria-live": "polite", "aria-label": t("suggestion"), title: visible.text }, visible.text), showShortcutHint && /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      title: visible.text,
      "aria-label": t("accept"),
      onPointerDown: (event) => event.preventDefault(),
      onClick: () => {
        if (accept()) {
          marker.current?.closest("[data-composer-card]")?.querySelector("[data-composer-input]")?.focus({ preventScroll: true });
        }
      }
    },
    mobile ? t("space") : "Tab"
  )) : null;
}
function PredictionSwitch({ checked, onChange, label, describedBy }) {
  return /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      role: "switch",
      "aria-checked": checked,
      "aria-label": label,
      "aria-describedby": describedBy,
      "data-dsh-prediction-switch": true,
      onClick: () => {
        onChange(!checked);
      }
    },
    /* @__PURE__ */ React.createElement("span", null)
  );
}
function ComposerSettings({ t }) {
  const enabled2 = useEnabled();
  const descriptionId = React.useId();
  return /* @__PURE__ */ React.createElement("div", { "data-dsh-prediction-setting": true }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", null, t("toggle")), /* @__PURE__ */ React.createElement("div", { id: descriptionId }, t("description"))), /* @__PURE__ */ React.createElement(PredictionSwitch, { checked: enabled2, onChange: setEnabled, label: t("toggle"), describedBy: descriptionId }));
}
function apply(ctx) {
  ctx.effect(() => ctx.locale.register(ns, { en, zh }));
  ctx.effect(() => {
    const style = document.createElement("style");
    style.textContent = styles;
    document.head.append(style);
    window.addEventListener("storage", syncPreference);
    return () => {
      style.remove();
      window.removeEventListener("storage", syncPreference);
    };
  });
  ctx.slots.inject("conversation.input.overlay", () => ctx.slots.register({
    name: "conversation.input.overlay",
    id: name,
    locale: ns
  }, Overlay));
  ctx.slots.inject("settings.general.group.interaction.item", () => ctx.slots.register({
    name: "settings.general.group.interaction.item",
    id: name,
    order: 10,
    locale: ns
  }, ComposerSettings));
}

return module.exports;
}});
