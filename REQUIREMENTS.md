# Shift-JIS 发送器 — 需求规格

> 状态：已实现 v0.3.0（基于 `composer.submitTransform` Client Extension 合同）。
>
> 目标目录：`extensions/shift-jis-composer/`
>
> 需求来源：用户确认的基础转换、字符位置重排、换行控制、有限 ASCII 映射和分块乱码需求。

## 1. 目标

在发送主界面输入和 Agent 侧栏输入时，把将被发送到模型的文本替换为指定的“Shift-JIS 化”文本，并在提交时发送一条站内 info 通知。

本插件只改变实际提交的内容和当前草稿显示，不修改附件、历史中已经提交的消息或其他输入入口。

## 2. 生效范围

仅处理以下两个 `ChatComposer` 实例：

1. 主界面扮演/沟通输入：
   - 位于 `data-loom-object="agent-composer-layer"` 内；
   - 底层表单为 `form[data-loom-component="chat-composer"]`；
   - 输入容器为 `.airp__chat-composer-module__inputSurface`；
   - 实际文本节点为该容器内的 `textarea`。
2. Agent 侧栏输入：
   - 位于 `[data-loom-component="agent-chat-panel"]` 内；
   - 选择器结构同上。

明确排除：

- 阅读流中的内联“继续与 Agent 对话”输入；
- 历史用户输入的编辑/重试/删除界面（`UserInputEditor`）；
- 其他任何 `textarea` 或表单。

实现不应依赖第二个相同的 `inputSurface` 类名；项目中目前只有一个该类名，且它在容器 `div` 上，不在 `textarea` 上。

## 3. 文本转换

### 3.1 非纯 ASCII 文本

使用以下语义：

```js
new TextDecoder('shift_jis').decode(
  new TextEncoder().encode(originalText)
)
```

即：先得到原文本的 UTF-8 字节，再把这些字节按 Shift-JIS 解码为 Unicode 字符串。无效序列使用 `TextDecoder` 默认的 U+FFFD 替换行为，不抛错。

确认样例：

```text
输入：你好，世界！
发送：菴�螂ｽ�御ｸ也阜��
```

模型收到的必须是发送值，而不是原始输入。

### 3.2 纯 ASCII 文本

如果文本去除空白后非空，且所有字符都属于 ASCII（U+0000–U+007F），则必须确保可见英文字符也会变化，不能因为 Shift-JIS 兼容 ASCII 而原样发送。

转换要求：

- 使用发送时的当前时间生成 32 位种子，例如 `Date.now() >>> 0`；
- 使用以该种子初始化的确定性伪随机函数；
- 对每个 ASCII 字母和数字施加随机偏移/映射，输出必须为可显示的 Unicode 字符；
- 禁止输出控制字符、孤立代理项、私用区字符或不可见字符；
- 空格、标点、制表符、回车和换行保持原样，保持原有排版；
- 同一次提交使用同一个种子，转换过程可复现；
- 不同提交因种子不同应产生不同结果。

建议实现从固定的可见 Unicode 范围中由种子选择目标码点，例如平假名、片假名、CJK 或全角字符范围。具体范围可在实现评审时确定，但必须满足上述可见性与变化性要求。

混合文本（同时包含 ASCII 与> U+007F 字符）按 3.1 处理，不对其中的 ASCII 部分额外随机化。

### 3.3 纯空白与仅附件

提供两个独立设置项，默认均为关闭：

- `injectWhitespaceOnly`：纯空白文本是否也随机注入内容；
- `injectAttachmentsOnly`：仅附件、没有文本时是否随机注入内容。

行为：

- 关闭时：不增加文本、不改变原有发送行为、不发送本插件的通知。
- 开启时：如果表单确实发生提交且满足对应条件，生成一段由当前时间种子驱动的可见随机文本并加入提交内容；通知按第 4 节发送。
- 如果纯空白输入没有附件且表单本身不允许提交，则插件不负责绕过宿主校验。
- 注入内容应使用与纯 ASCII 随机转换相同的可打印字符约束；默认长度为 12 个可见字符。
- 附件本身永不修改。

### 3.4 乱码字符位置重排

提供设置项 `scramblePositions`，默认关闭。

开启后，对本次已经完成转换或注入的文本再做一次基于同一发送种子的随机位置重排：

- 只重排可见字符，空白、制表符、回车和换行保持原位置；
- 保持文本总长度和字符多重集不变；
- 使用 Fisher-Yates 等确定性随机置换；
- 同一发送种子结果可复现，不同发送应产生不同顺序；
- 至少有两个可见字符时，必须实际改变字符顺序；
- 只有发生转换/注入时才执行重排和通知。

### 3.5 Shift-JIS 开关

提供设置项 `shiftJisEnabled`，默认开启。

- 开启时，非纯 ASCII 文本执行 UTF-8 字节 → Shift-JIS 解码；
- 关闭时，该步保持原文本不变；
- 纯 ASCII 的时间种子随机化仍然独立生效，避免英文原样通过。

### 3.6 有限 ASCII 乱码

提供设置项 `asciiMojibakeEnabled`，默认关闭。

开启后，在 Shift-JIS 步骤之后，将所有非空白码点随机映射到固定可见 ASCII 字符集：

```text
!@#$%^&*()_+-=[]{};:,.<>/?\|~
```

- 空白、换行保持原位置；
- 每个非空白字符映射为一个 ASCII 符号；
- 结果只包含白名单 ASCII 符号和原有空白；
- 使用时间种子随机化，不同发送结果不同；
- 可以与 Shift-JIS、位置重排、分块乱码叠加。

### 3.7 分块乱码

提供设置项 `blockMojibakeEnabled`，默认关闭。

开启后，在位置重排之后执行：

- 从可见字符中随机选择若干连续块；
- 使用时间种子为每块生成新的可见 Unicode 乱码字符；
- 只替换部分可见内容，不全量覆盖；
- 不改变空白和换行位置；
- 可以叠加在 Shift-JIS、有限 ASCII、位置重排之上；
- 保证至少产生一个可观测的字符块变化。

### 3.8 换行控制

提供两个设置项：

- `preserveLineBreaks`：是否保留换行，默认开启；
- `lineBreakCount`：每个原始换行扩展为几个换行，默认 1，范围 1–20。

行为：

- CRLF / CR 统一规范为 LF；
- 开启保留时：每个原始 LF 替换为 `lineBreakCount` 个 LF；
- 关闭保留时：每个原始换行替换为一个空格；
- 换行控制在最终乱码层之后执行。

## 4. 通知

触发条件：插件实际替换或注入了提交文本。

通知内容固定为：

```text
内容已被替换，玩得开心！
```

通知级别固定为：

```text
info
```

时机：提交动作发生时，不等待网络成功。因为平台没有提供“发送成功确认”回调，通知文案不承诺网络成功。

实现使用 Client Extension 的 `ctx.notifications.show(...)`，并声明/申请 `ui.notify`。如果用户未授予通知权限，文本转换仍然生效，通知失败只记录 warning，不阻断发送。

宿主对同一扩展有 10 秒最多 3 条通知的限流；本插件接受该平台限制，发生限流时捕获并记录失败，不伪装为成功通知。

## 5. 草稿与失败语义

- 转换后的内容必须成为当前 composer 的提交值，并反映到当前输入框/草稿状态后再发送。
- 发送请求失败、被取消或被拒绝时，保留转换后的文本，不恢复原文。
- 发送被宿主接受并完成后，沿用现有 composer 清空逻辑。
- 不修改 localStorage 以外的宿主数据；不直接调用后端接口；不创建 Server Module。

## 6. 扩展形式

- 纯 Client Module，无 Server Module。
- Manifest v2。
- 使用现成的扩展设置系统保存布尔配置项和换行数量数字配置项。
- 使用正式 host 能力 `composer.submitTransform`，不直接修改宿主 DOM。
- 需要声明并申请：
  - `ui.notify`：发送站内通知；
  - `composer.submitTransform`：在提交前转换用户内容。
- Manifest 运行时贡献为 `contributes.composerTransforms[]`，Surfaces 固定为 `narrative` 与 `agent`。

建议的 manifest 身份：

```text
id: shift-jis-composer
folder: extensions/shift-jis-composer
module: client
```

## 7. 生命周期

- 启用后自动激活，不要求用户额外点击命令。
- 禁用、重载、卸载时释放所有注册、订阅和待处理状态。
- 不允许同一模块实例重复注册，防止一次提交被转换两次。
- 转换逻辑为同步函数；通知异步发送且失败不导致提交失败。

## 8. 验收样例

### 8.1 编码

```text
你好，世界！ -> 菴�螂ｽ�御ｸ也阜��
こんにちは   -> 縺薙ｓ縺ｫ縺｡縺ｯ
```

### 8.2 纯 ASCII

`Hello, world!` 发送后不再是原文字符串，但空格、标点和换行保留；两次发送的目标文本不相同。

### 8.3 范围

- 主界面发送：转换。
- Agent 侧栏发送：转换。
- 阅读流内联回复：不转换。
- 历史输入编辑/重试/删除：不转换。

### 8.4 设置

- 仅附件 + `injectAttachmentsOnly=false`：发送空文本 + 附件，无本插件通知。
- 仅附件 + `injectAttachmentsOnly=true`：发送随机可见文本 + 附件，并发送 info 通知。
- 纯空白 + 有附件 + `injectWhitespaceOnly=false`：不注入，无通知。
- 纯空白 + 有附件 + `injectWhitespaceOnly=true`：加入随机文本，并发送 info 通知。
- `scramblePositions=true`：转换后的可见字符顺序被随机打乱，空白和换行位置不变，发送 info 通知。
- `asciiMojibakeEnabled=true`：非空白字符全部变为白名单 ASCII 符号。
- `blockMojibakeEnabled=true`：只有部分连续可见字符块被再次替换。
- `preserveLineBreaks=false`：原换行变为空格。
- `preserveLineBreaks=true` 且 `lineBreakCount=3`：每个原换行变为三个换行。

### 8.5 失败

服务端拒绝发送后，输入框仍保留转换/注入后的文本。

## 9. 非目标

- 不做真正的 Shift-JIS 原始字节传输；当前消息协议是 JSON/Unicode，本插件只替换 Unicode 字符串。
- 不修改附件内容、附件文件名或上传编码。
- 不转换内联沟通和历史编辑输入。
- 不发送系统级浏览器通知，只使用 Loom Studio 站内通知。
- 不保证 Shift-JIS 转换可逆。
