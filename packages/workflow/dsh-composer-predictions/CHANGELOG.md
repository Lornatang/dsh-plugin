# Changelog

## 0.1.7

- Wrap suggestions to the editor width, show a passive shortcut hint until the first acceptance, and restore the same suggestion after clearing either a manual or accepted draft.
- Accept with Tab, Right Arrow, Enter or mobile Space, including full-width spaces. Leave IME candidate selection to the editor.
- Keep the latest request and final reply together during long tool runs. Allow concrete follow-ups to completed steps.

## 0.1.6

- Require DeepSeek Harness `>=0.4.0-rc.2` and update the development dependencies to match the rc.2 host.

## 0.1.5

- Require DeepSeek Harness `>=0.4.0-alpha.1`. Upgrade DSH before installing this release.
- Update the session and client dependencies for DSH 0.4. Verify desktop Tab, mobile Space, dismissal and saved preferences in the Web client.

## 0.1.4

- Declare DSH host compatibility as `^0.3.0-rc.4` in `engines.dsh`.

## 0.1.3

- Cancel abandoned predictions when typing or leaving a session, and retry a cancelled turn instead of reusing an empty result.
- Allow 30 seconds and 512 output tokens for a prediction, so full suggestions fit even in CJK text.
- Keep the native-style settings switch inside the plugin and render suggestions in the composer overlay slot without portaling into host markup.
- Use the DSH placeholder color for unaccepted suggestions in light and dark themes.
- Align the Cordis dependency range with the other DSH plugins.

## 0.1.2

- Restore the same gray suggestion when an accepted draft is cleared before sending, so it can be accepted again.

## 0.1.1

- Move Show predictions to General settings under Interaction and shortcuts and use the native DSH switch.
- Hide the desktop shortcut hint after the first successful Tab accept and keep Tab available for later suggestions.

## 0.1.0

- Add next-message suggestions to the DSH composer after a completed model reply.
- Allow users to accept the suggestion as a draft, dismiss it, or disable predictions in General settings.
