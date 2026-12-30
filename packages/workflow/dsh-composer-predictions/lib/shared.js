export const predictionPath = '/plugins/composer-predictions';
export function predictionKey(event, mobile) {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229
        || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
        return;
    if (event.key === 'Escape')
        return 'dismiss';
    if (event.key === 'Tab' || event.key === 'ArrowRight' || event.key === 'Enter')
        return 'accept';
    if (mobile && isSpace(event.key))
        return 'accept';
}
export function isSpace(value) {
    return value === ' ' || value === '\u3000';
}
