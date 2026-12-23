export const styles = `
  [data-composer-placeholder]:has(~ [data-dsh-composer-prediction]) { visibility: hidden; }
  [data-composer-input][data-composer-composing] ~ [data-dsh-composer-prediction] { visibility: hidden; }
  [data-dsh-composer-prediction] {
    position: absolute;
    inset: 3px 8px auto 14px;
    display: flex;
    align-items: baseline;
    gap: 8px;
    pointer-events: none;
    color: var(--dsw-alias-label-secondary, GrayText);
  }
  [data-dsh-composer-prediction] > span {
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
