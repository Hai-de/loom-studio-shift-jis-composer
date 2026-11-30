# ~~Shift-JIS 发送器~~ Meta狂氣~如同外神一样发言！！！

把 Loom Studio 主界面和 Agent 侧栏的提交文本转换成可叠加的乱码，并在提交时发送站内提醒。

## 乱码层

处理顺序：

```text
原始换行规范/策略
  -> Shift-JIS（可选）
  -> 有限 ASCII 乱码映射（可选）
  -> 可见字符位置重排（可选）
  -> 分块乱码（可选）
  -> 换行保留/扩展
```

- Shift-JIS：UTF-8 字节按 Shift-JIS 解码为 Unicode 乱码。
- 有限 ASCII：把所有非空白字符随机映射到固定的可见 ASCII 符号集。
- 位置重排：随机打乱可见字符顺序，保持空白和换行位置。
- 分块乱码：在已有乱码和重排之上，再随机替换部分连续可见字符块。
- 纯 ASCII 英文仍会先经过时间种子随机化，避免 Shift-JIS 对 ASCII 是恒等变换。
- 纯空白与仅附件可在设置中分别开启随机文本注入。
- 换行可保留或替换为空格；保留时，每个原始换行可扩展为 1–20 个换行。
- 发送失败时保留转换后的草稿，不自动恢复原文。

完整需求见 [REQUIREMENTS.md](./REQUIREMENTS.md)。

## 设置

- `启用 Shift-JIS 乱码`：默认开启
- `启用有限 ASCII 乱码`：默认关闭
- `随机重排乱码字符位置`：默认关闭
- `启用分块乱码`：默认关闭
- `保留内容换行`：默认开启
- `每个换行扩展为几个换行`：默认 1，范围 1–20
- `纯空白也注入随机乱码`：默认关闭
- `仅附件也注入随机乱码`：默认关闭

## 启用

1. 将本目录放在 Loom Studio 的 `extensions/shift-jis-composer/`。
2. 重启服务或在扩展中心重新发现/重载扩展。
3. 启用 `client` 模块，并允许 `ui.notify`。
4. 在扩展设置中组合需要的乱码层。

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
