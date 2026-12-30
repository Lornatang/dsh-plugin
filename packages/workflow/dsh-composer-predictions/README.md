# Composer Predictions for DeepSeek Harness

English | [中文](README.zh.md)

After a reply, the empty composer may show a suggestion in gray. Press **Tab**, **Right Arrow**, or **Enter** to turn it into an editable draft. On mobile, press **Space**. Accepting a suggestion only fills the composer. Review the draft before sending it.

The shortcut hint disappears after your first acceptance. You can also type your own message. Clearing either draft before sending brings back the same suggestion. Press **Esc** to dismiss it for this turn.

In DSH, open **Settings → General → Interaction and shortcuts** to toggle **Show predictions**. The setting defaults to on for the installed browser or desktop client. Predictions work in ordinary interactive DSH sessions with an available model after a completed reply.

## Install

Requires DSH `>=0.4.0-rc.2`.

### From npm

For DSH Desktop, open the app once to initialize its profile, quit it fully, and run the bundled `dsh` command. Reopen Desktop after installation. [Desktop plugin commands](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/desktop/README.md#bundled-command-runtime)

```sh
dsh plugin --profile desktop add @lornatang/dsh-composer-predictions
```

For DSH Web, run the following command and restart the Web host.

```sh
dsh plugin --profile web add @lornatang/dsh-composer-predictions
```

Append `@<version>` to the package name to install a specific version.

### From a tarball

Download the plugin tarball from [GitHub Releases](https://github.com/Lornatang/dsh-plugin/releases?q=dsh-composer-predictions&expanded=true), or build it from this package directory.

```sh
npm ci
npm pack
```

Use the tarball's path in place of the package name in the command for your profile.

## Model and context

The plugin makes a short auxiliary request using the model route from the latest reply. It passes bounded, visible user and assistant text from that session. It uses no model tools or external lookups. A suggestion can be skipped, and model errors leave the normal composer available. Usage follows the configured provider's terms for auxiliary requests.

## Development

```sh
npm test
npm run test:dsh
```

The second command installs the packed bundle into a temporary DSH Web profile and exercises the composer in Chrome with a deterministic model fixture. Set `DSH_TEST_EXECUTABLE` or `CHROME_PATH` to override discovery.
