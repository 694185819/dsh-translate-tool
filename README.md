# dsh-translate-tool · 译声翻译

A translation panel for [DeepSeek Harness](https://github.com/deepseek-ai). Paste a sentence, get the translation and the source-language romanization, and hear either side read aloud with Google Translate's voice.

一个给 DeepSeek Harness 的翻译面板：粘贴句子即出译文和**罗马音**，还能用 Google 翻译的原声朗读。

## Features / 功能

- **Paste to translate** — paste Japanese (or any language) into the box and the translation plus romanization appear immediately; typing translates after a short pause. 粘贴即翻译，输入停顿约 0.9 秒也会自动翻译。
- **Romanization** — Japanese and Korean sources show Google's romanization; a Chinese target also shows pinyin. 日语、韩语原文显示罗马音，中文译文显示拼音。
- **Google Translate speech** — speaker buttons on both the source and the translation, with normal and slow speed. 原文与译文各有一个朗读按钮，可切正常/慢速。
- **History and copy** — the last 12 translations stay in the panel; copy the result with one click. 最近 12 条翻译可点击重译，译文一键复制。
- **Theme-native UI** — the panel uses the host's `--dsw-alias-*` tokens, light and dark themes included. 跟随宿主主题。
- **Clear button** — the ✕ inside the input clears the text and the result. 输入框右上角的 ✕ 清空输入与结果。

The repository also ships a standalone Windows floating widget in [`floating/`](floating/) (always-on-top, collapses into a capsule docked inside the Harness window). It is **not** part of the DSH plugin and does not install with it; it needs Python with tkinter, and the launcher picks up the Python bundled with DSH.

## Install / 安装

From GitHub:

```sh
dsh plugin add github:694185819/dsh-translate-tool
```

Or install the packed tarball in **Settings → Plugins → Add plugin**. Restart or refresh the Web page if the launcher does not appear.

## Usage / 用法

1. Click the **翻译** button at the bottom-right corner of the Web GUI.
2. Pick the source language (default *Detect language*) and the target language.
3. Paste or type a sentence — the translation and romanization appear without pressing a button. `Ctrl/⌘ + Enter` and the **翻译** button also work.
4. Use **朗读原文 / 朗读译文** to hear either side, and **慢速** for slowed speech.

## How it works / 实现

The Host half registers two same-origin routes that proxy Google's public endpoints, because a browser cannot call them directly (CORS):

- `POST /translate-tool/translate` → `translate.googleapis.com/translate_a/single` (`dj=1&dt=t&dt=rm`), returning the translation, the detected language, and the source/target romanization.
- `GET /translate-tool/tts` → `translate.google.com/translate_tts`, returning MP3 audio; long text is split on punctuation and stitched back together, with a small LRU cache.

Both routes accept only same-origin callers (an `Origin` header, when present, must match the `Host`). The Client half registers a floating button and a modal panel in the `shell.overlay` slot.

No model or LLM is involved: translation and speech are plain HTTPS requests, so they cost no tokens. 不经过大模型，不消耗 token。

## Limits / 限制

- Needs network access to `translate.googleapis.com` and `translate.google.com`; the panel reports a network error when Google is unreachable.
- Entered text is sent to Google Translate. 输入的文字会发送到 Google。
- At most 5000 characters per translation and 2400 per speech request.
- Google controls the romanization: a language it does not transliterate (English, for example) shows no romanization line.

## License

MIT
