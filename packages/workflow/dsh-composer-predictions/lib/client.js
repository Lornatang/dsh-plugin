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
  if (event.key === "Tab" || event.key === "ArrowRight" || event.key === "Enter") return "accept";
  if (mobile && isSpace(event.key)) return "accept";
}
function isSpace(value) {
  return value === " " || value === "\u3000";
}

// src/client/preferences.ts
var import_react = require("react");
var enabledKey = "dsh-composer-predictions:enabled";
var hintKey = "dsh-composer-predictions:tab-hint-seen";
var listeners = /* @__PURE__ */ new Set();
function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
var enabled = read(enabledKey) !== "false";
var hintSeen = read(hintKey) === "true";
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
  if (event.key !== enabledKey && event.key !== hintKey && event.key !== null) return;
  enabled = read(enabledKey) !== "false";
  hintSeen = read(hintKey) === "true";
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
function dismissShortcutHint() {
  if (hintSeen) return;
  hintSeen = true;
  save(hintKey, true);
}
function useEnabled() {
  return (0, import_react.useSyncExternalStore)(subscribe, () => enabled);
}
function useShortcutHintSeen() {
  return (0, import_react.useSyncExternalStore)(subscribe, () => hintSeen);
}

// src/client/styles.ts
var styles = `
  [data-composer-card]:has([data-dsh-composer-prediction]) [data-composer-placeholder] { visibility: hidden; }
  [data-composer-card]:has([data-composer-input][data-composer-composing]) [data-dsh-composer-prediction] { visibility: hidden; }
  [data-composer-card]:has([data-dsh-composer-prediction]) [data-composer-input] {
    height: var(--dsh-prediction-height, auto);
  }
  [data-dsh-composer-prediction] {
    position: absolute;
    z-index: 1;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
    font-family: var(--dsw-font-family);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--dsw-alias-label-caption, GrayText);
  }
  [data-dsh-prediction-hint] {
    display: inline-block;
    margin-inline-start: 6px;
    border-radius: 7px;
    padding: 2px 7px;
    line-height: 16px;
    font-size: 0.875em;
    font-weight: normal;
    white-space: nowrap;
    color: var(--dsw-alias-label-tertiary, GrayText);
    background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent);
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
  description: "Suggest your next message based on the conversation. Press Tab to accept.",
  mobileDescription: "Suggest your next message based on the conversation. Press Space to accept.",
  suggestion: "Suggested next message",
  tab: "Press Tab to accept",
  space: "Space to accept"
};
var zh = {
  toggle: "\u663E\u793A\u9884\u6D4B",
  description: "\u6839\u636E\u5BF9\u8BDD\u5185\u5BB9\u5EFA\u8BAE\u4E0B\u4E00\u6761\u6D88\u606F\u3002\u6309 Tab \u952E\u63A5\u53D7\u3002",
  mobileDescription: "\u6839\u636E\u5BF9\u8BDD\u5185\u5BB9\u5EFA\u8BAE\u4E0B\u4E00\u6761\u6D88\u606F\u3002\u6309\u7A7A\u683C\u952E\u63A5\u53D7\u3002",
  suggestion: "\u4E0B\u4E00\u6761\u6D88\u606F\u5EFA\u8BAE",
  tab: "\u6309 Tab \u952E\u63A5\u53D7",
  space: "\u6309\u7A7A\u683C\u952E\u63A5\u53D7"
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
function alignPreview(preview, editor) {
  const anchor = preview.closest("[data-composer-overlay]");
  const scroll = editor.closest("[data-input-scroll]");
  const syncScroll = () => {
    preview.scrollTop = scroll?.scrollTop ?? 0;
  };
  const layout = () => {
    const field = editor.getBoundingClientRect();
    const origin = anchor.getBoundingClientRect();
    const style = getComputedStyle(editor);
    const top = parseFloat(style.paddingTop);
    const left = parseFloat(style.paddingLeft);
    preview.style.top = field.top - origin.top + top + (scroll?.scrollTop ?? 0) + "px";
    preview.style.left = field.left - origin.left + left + "px";
    preview.style.width = field.width - left - parseFloat(style.paddingRight) + "px";
    preview.style.maxHeight = "calc(var(--dsh-composer-text-max-height, 14lh) - " + style.paddingTop + ")";
    editor.style.setProperty("--dsh-prediction-height", top + preview.scrollHeight + "px");
    syncScroll();
  };
  const observer = new ResizeObserver(layout);
  observer.observe(editor);
  observer.observe(preview);
  scroll?.addEventListener("scroll", syncScroll);
  layout();
  return () => {
    observer.disconnect();
    scroll?.removeEventListener("scroll", syncScroll);
    editor.style.removeProperty("--dsh-prediction-height");
  };
}
function Overlay(props) {
  const enabled2 = useEnabled();
  const ready = props.useSession((session) => session.openState === "open" && !session.running && !session.blank && !session.removed && !session.subagent && !session.pendingSubmissions.length && !session.awaitingFirstTurn);
  return enabled2 && ready ? /* @__PURE__ */ React.createElement(TurnPrediction, { key: props.sessionId, ...props }) : null;
}
function TurnPrediction({ sessionId, useInput, inputActions, useMobile, t }) {
  const mobile = useMobile();
  const showShortcutHint = !useShortcutHintSeen();
  const input = useInput((value) => value);
  const marker = React.useRef(null);
  const imeFrame = React.useRef(0);
  React.useLayoutEffect(() => () => cancelAnimationFrame(imeFrame.current), []);
  const [candidate, setCandidate] = React.useState();
  const empty = canInsert(input);
  const submitting = input.phase === "sending" || input.phase === "submitting" || input.queue.length > 0;
  React.useEffect(() => {
    if (submitting) setCandidate(null);
    if (!empty || candidate !== void 0) return;
    const controller = new AbortController();
    void fetchPrediction(sessionId, controller.signal).catch(() => null).then((prediction) => {
      if (controller.signal.aborted) return;
      setCandidate(prediction && dismissed.get(sessionId) !== prediction.turnSeq ? prediction : null);
    });
    return () => controller.abort();
  }, [candidate, empty, sessionId, submitting]);
  const visible = empty ? candidate : null;
  React.useLayoutEffect(() => {
    const preview = marker.current;
    if (!visible || !preview) return;
    const editor = preview.closest("[data-composer-card]")?.querySelector("[data-composer-input]");
    if (!editor?.isContentEditable) return;
    const resetLayout = alignPreview(preview, editor);
    const pauseForIme = () => {
      cancelAnimationFrame(imeFrame.current);
      preview.style.visibility = "hidden";
      imeFrame.current = requestAnimationFrame(() => {
        imeFrame.current = 0;
        preview.style.removeProperty("visibility");
      });
    };
    const accept = () => {
      const span = inputActions.captureInsertion();
      if (span.draftRev !== input.draftRev || !inputActions.insertText(visible.text, span)) return false;
      dismissShortcutHint();
      return true;
    };
    const keydown = (event) => {
      if (event.keyCode === 229) return pauseForIme();
      if (imeFrame.current || editor.hasAttribute("data-composer-composing")) return;
      const action = predictionKey(event, mobile);
      if (action === "dismiss") {
        dismiss(sessionId, visible.turnSeq);
        setCandidate(null);
      } else if (action !== "accept" || !accept()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const beforeInput = (event) => {
      if (!event.defaultPrevented && !event.isComposing && event.cancelable && event.inputType === "insertText" && mobile && isSpace(event.data) && !editor.hasAttribute("data-composer-composing") && accept()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    editor.addEventListener("keydown", keydown, true);
    editor.addEventListener("beforeinput", beforeInput, true);
    editor.addEventListener("compositionend", pauseForIme, true);
    return () => {
      resetLayout();
      editor.removeEventListener("keydown", keydown, true);
      editor.removeEventListener("beforeinput", beforeInput, true);
      editor.removeEventListener("compositionend", pauseForIme, true);
    };
  }, [input.draftRev, inputActions, mobile, sessionId, visible]);
  return visible ? /* @__PURE__ */ React.createElement("div", { ref: marker, "data-dsh-composer-prediction": true }, /* @__PURE__ */ React.createElement("span", { "aria-live": "polite", "aria-label": t("suggestion") }, visible.text), showShortcutHint && /* @__PURE__ */ React.createElement("span", { "data-dsh-prediction-hint": true }, mobile ? t("space") : t("tab"))) : null;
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
function ComposerSettings({ t, useMobile }) {
  const mobile = useMobile();
  const enabled2 = useEnabled();
  const descriptionId = React.useId();
  return /* @__PURE__ */ React.createElement("div", { "data-dsh-prediction-setting": true }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", null, t("toggle")), /* @__PURE__ */ React.createElement("div", { id: descriptionId }, t(mobile ? "mobileDescription" : "description"))), /* @__PURE__ */ React.createElement(PredictionSwitch, { checked: enabled2, onChange: setEnabled, label: t("toggle"), describedBy: descriptionId }));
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
