export const styles = `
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
`
