# Composer Predictions for DeepSeek Harness

Get an optional suggestion for your next message after a model reply. The suggestion appears in the empty composer. Press **Tab** on desktop or **Space** on mobile to insert it as an editable draft. The desktop shortcut hint disappears once you accept a suggestion with Tab. You can tap a visible shortcut, press **Esc** to dismiss, or simply start typing. You decide when to send the draft.

In DSH, open **Settings → General → Interaction and shortcuts** to toggle **Show predictions**. The setting defaults to on for the installed browser or desktop client. Predictions work in ordinary interactive DSH sessions with an available model after a completed reply.

## Install

Use the Web profile or a DSH desktop profile that hosts the Web client. The plugin was verified on DSH 0.3.0-rc.4.

```sh
npm ci
npm pack
dsh plugin --profile web add ./lornatang-dsh-composer-predictions-0.1.1.tgz
```

Restart the profile after installation.

## Model and context

The plugin makes a short auxiliary request using the model route from the latest reply. It passes bounded, visible user and assistant text from that session. It uses no model tools or external lookups. A suggestion can be skipped, and model errors leave the normal composer available. Usage follows the configured provider's terms for auxiliary requests.

## Development

```sh
npm test
npm run test:dsh
```

The second command installs the packed bundle into a temporary DSH Web profile and exercises the composer in Chrome with a deterministic model fixture. Set `DSH_TEST_EXECUTABLE` or `CHROME_PATH` to override discovery.
