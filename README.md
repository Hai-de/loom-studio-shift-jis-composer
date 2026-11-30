# ~~Shift-JIS 发送器~~ Meta狂氣~如同外神一样发言！！！

把 Loom Studio 主界面和 Agent 侧栏的发送文本替换成 Shift-JIS 乱码，并在提交时发送站内提醒。

- 非纯 ASCII：UTF-8 字节按 Shift-JIS 解码为 Unicode 乱码。
- 纯 ASCII：保留空格与标点，用时间种子随机替换字母和数字。
- 纯空白与仅附件：可在扩展设置中分别开启随机文本注入。
- 可选随机重排：进一步打乱转换后的可见字符位置，同时保持空白和换行位置不变。
- 发送失败时保留替换后的草稿，不自动恢复原文。

完整需求见 [REQUIREMENTS.md](./REQUIREMENTS.md)。

## 启用

1. 将本目录放在 Loom Studio 的 `extensions/shift-jis-composer/`。
2. 重启服务或在扩展中心重新发现/重载扩展。
3. 启用 `client` 模块，并允许 `ui.notify`。
4. 在扩展设置中按需开启“纯空白也注入随机乱码”“仅附件也注入随机乱码”和“随机重排乱码字符位置”。

模块没有 Command / Renderer，因此启用后会自动激活并注册提交转换。转换只覆盖主界面与 Agent 侧栏；历史编辑和阅读流内联回复不会被转换。

## 权限

Client Module 需要：

- `composer.submitTransform`：在提交前转换主界面与 Agent 侧栏文本。
- `ui.notify`：发送“内容已被替换，玩得开心！”站内通知。

## 开发

插件是纯 JavaScript Client Module，无构建步骤：

```bash
node --check client.js
node --test test/*.test.js
```
