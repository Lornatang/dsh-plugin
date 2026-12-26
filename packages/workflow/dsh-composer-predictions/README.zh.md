# DSH 输入框预测

[English](README.md) | 中文

模型回复结束后，空白输入框里可能出现一条下一消息建议。桌面按 **Tab**，移动端按 **空格**，或点按显示中的快捷键提示，把建议填为可编辑草稿。桌面首次按 Tab 接受建议后，快捷键提示将隐藏，Tab 仍可继续使用。按 **Esc** 可以忽略，也可以直接输入自己的消息。草稿由你决定何时发送。

接受建议后，如果在发送前清空草稿，同一条建议会重新以灰字显示。

在 **设置 → 常规 → 交互与快捷键** 中可以切换 **显示预测**。安装后默认开启，开关保存在当前浏览器或桌面客户端。普通交互会话在模型成功完成回复后可以显示建议。

## 安装

需要 DSH `>=0.4.0-alpha.1`。

### 从 npm 安装

使用 DSH Desktop 时，先启动一次以初始化 profile，完全退出应用后使用 Desktop 自带的 `dsh` 命令安装。安装完成后重新打开 Desktop。 [Desktop 插件命令](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/desktop/README.md#bundled-command-runtime)

```sh
dsh plugin --profile desktop add @lornatang/dsh-composer-predictions
```

使用 DSH Web 时，执行下面的命令，然后重启 Web Host。

```sh
dsh plugin --profile web add @lornatang/dsh-composer-predictions
```

如果要安装指定版本，在包名后追加 `@<版本号>`。

### 从安装包安装

可以从 [GitHub Releases](https://github.com/Lornatang/dsh-plugin/releases?q=dsh-composer-predictions&expanded=true) 下载安装包，也可以在本插件目录运行以下命令打包。

```sh
npm ci
npm pack
```

安装时，在对应 profile 的命令中用安装包路径替换 npm 包名。

## 模型与上下文

插件使用上一轮回复的模型路由发出一次短请求，只传入当前会话中有限范围的可见用户和助手文本。预测过程没有工具调用或外部检索。模型可以跳过预测，生成失败时输入框可以继续使用。预测请求按所配置模型提供方的规则计量。

## 开发与验证

```sh
npm test
npm run test:dsh
```

第二条命令将打包产物安装到临时 DSH Web profile，并使用固定测试模型在 Chrome 中验证输入框交互。可通过 `DSH_TEST_EXECUTABLE` 或 `CHROME_PATH` 指定本机程序。
