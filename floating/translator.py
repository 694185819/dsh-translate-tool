"""译声 · Windows 悬浮翻译

一个始终置顶的无边框小窗：粘贴日语（或任何语言）立刻显示译文和罗马音，
用 Google 翻译的原声朗读原文/译文，支持正常与慢速。

只依赖 Python 标准库：tkinter 负责界面，urllib 负责联网，winmm 负责播放 MP3。
翻译和朗读直接请求 Google 的公开接口，不经过任何大模型，不消耗 token。

    pythonw translator.py

快捷键：Ctrl + Alt + T 显示/隐藏（被占用时窗口会提示）。
"""

from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import hashlib
import json
import os
import queue
import sys
import tempfile
import threading
import time
import tkinter as tk
import urllib.error
import urllib.parse
import urllib.request

API_TRANSLATE = "https://translate.googleapis.com/translate_a/single"
API_TTS = "https://translate.google.com/translate_tts"
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)

MAX_TRANSLATE_CHARS = 5000
MAX_SPEECH_CHARS = 2400
TTS_CHUNK_CHARS = 170
REQUEST_TIMEOUT = 20

FONT = "Microsoft YaHei UI"
BG = "#1e2126"
PANEL = "#272b32"
FIELD = "#191c21"
LINE = "#3a4048"
TEXT = "#e6e8eb"
DIM = "#98a0aa"
ACCENT = "#5b8def"
ACCENT_DARK = "#4a7bd8"
ERR = "#f28b82"
ROM = "#9db8ff"

# 收起成胶囊时窗口大小，以及用于透明色的占位色（不会出现在界面上）。
CAPSULE_W, CAPSULE_H = 132, 38
MAGIC = "#010203"
HARNESS_PROCESS = "DeepSeek Harness.exe"

CONFIG_PATH = os.path.join(os.environ.get("APPDATA", tempfile.gettempdir()), "YishengFloat", "config.json")
CACHE_DIR = os.path.join(tempfile.gettempdir(), "yisheng-float-tts")

LANGS = [
    ("auto", "自动检测"),
    ("zh-CN", "中文（简体）"),
    ("zh-TW", "中文（繁體）"),
    ("en", "English"),
    ("ja", "日本語"),
    ("ko", "한국어"),
    ("fr", "Français"),
    ("de", "Deutsch"),
    ("es", "Español"),
    ("ru", "Русский"),
    ("it", "Italiano"),
    ("pt", "Português"),
    ("th", "ไทย"),
    ("vi", "Tiếng Việt"),
    ("ar", "العربية"),
    ("id", "Bahasa Indonesia"),
    ("tr", "Türkçe"),
]
LANG_LABEL = dict(LANGS)
SOURCE_LANGS = [code for code, _ in LANGS]
TARGET_LANGS = [code for code in SOURCE_LANGS if code != "auto"]

# 依次尝试，占用了就换下一个；界面上会显示实际注册成功的那一个。
HOTKEY_CANDIDATES = [
    (0x0003, 0x54, "Ctrl+Alt+T"),
    (0x0003, 0x47, "Ctrl+Alt+G"),
    (0x0003, 0x59, "Ctrl+Alt+Y"),
    (0x0007, 0x54, "Ctrl+Alt+Shift+T"),
]


def _round_rect_points(x0, y0, x1, y1, radius):
    """给 Canvas.create_polygon(smooth=True) 用的圆角矩形顶点。"""
    return [
        x0 + radius, y0, x1 - radius, y0, x1, y0, x1, y0 + radius,
        x1, y1 - radius, x1, y1, x1 - radius, y1, x0 + radius, y1,
        x0, y1, x0, y1 - radius, x0, y0 + radius, x0, y0,
    ]


# ── 配置 ──────────────────────────────────────────────────────────────────


def load_config() -> dict:
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as handle:
            data = json.load(handle)
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    return {}


def save_config(config: dict) -> None:
    try:
        os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)
        with open(CONFIG_PATH, "w", encoding="utf-8") as handle:
            json.dump(config, handle, ensure_ascii=False, indent=2)
    except Exception:
        pass


# ── Google 接口 ───────────────────────────────────────────────────────────


class TranslateError(RuntimeError):
    pass


def translate_text(text: str, source: str, target: str) -> dict:
    form = urllib.parse.urlencode(
        [("client", "gtx"), ("dj", "1"), ("sl", source), ("tl", target), ("dt", "t"), ("dt", "rm"), ("q", text)]
    ).encode("utf-8")
    request = urllib.request.Request(
        API_TRANSLATE,
        data=form,
        headers={
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            "Accept": "application/json, text/plain, */*",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
            raw = response.read()
    except urllib.error.HTTPError as error:
        if error.code == 429:
            raise TranslateError("请求太频繁，请稍后再试") from error
        raise TranslateError(f"Google 翻译返回 HTTP {error.code}") from error
    except Exception as error:
        raise TranslateError("无法连接 Google 翻译，请检查网络或代理") from error

    try:
        data = json.loads(raw.decode("utf-8"))
    except Exception as error:
        raise TranslateError("Google 翻译返回了无法解析的数据") from error

    sentences = data.get("sentences") or []
    translation = " ".join(s.get("trans") or "" for s in sentences).strip()
    if not translation:
        raise TranslateError("Google 翻译没有返回译文")

    detected = data.get("src") or "auto"
    return {
        "sourceText": text,
        "translation": translation,
        "source": detected if source == "auto" else source,
        "detected": source == "auto",
        "romanization": " ".join(s.get("src_translit") or "" for s in sentences).strip(),
        "targetRomanization": " ".join(s.get("translit") or "" for s in sentences).strip(),
        "to": target,
    }


def _split_for_tts(text: str, limit: int = TTS_CHUNK_CHARS) -> list[str]:
    clean = " ".join(text.split())
    if len(clean) <= limit:
        return [clean] if clean else []
    pieces, rest = [], clean
    while len(rest) > limit:
        cut = 0
        for index in range(limit, limit // 2, -1):
            if rest[index - 1] in "。．.!?！？；;，,、：: \n":
                cut = index
                break
        if cut <= 0:
            cut = limit
        pieces.append(rest[:cut].strip())
        rest = rest[cut:].strip()
    if rest:
        pieces.append(rest)
    return [piece for piece in pieces if piece]


def _strip_id3(data: bytes) -> bytes:
    if len(data) > 10 and data[:3] == b"ID3":
        size = ((data[6] & 0x7F) << 21) | ((data[7] & 0x7F) << 14) | ((data[8] & 0x7F) << 7) | (data[9] & 0x7F)
        start = 10 + size
        return data[start:] if start < len(data) else data
    return data


def fetch_speech(text: str, lang: str, slow: bool) -> bytes:
    chunks = _split_for_tts(text)
    if not chunks:
        raise TranslateError("没有可朗读的文字")
    parts = []
    for index, chunk in enumerate(chunks):
        query = urllib.parse.urlencode(
            {"ie": "UTF-8", "client": "tw-ob", "tl": lang, "q": chunk, **({"ttsspeed": "0.24"} if slow else {})}
        )
        request = urllib.request.Request(
            f"{API_TTS}?{query}",
            headers={"Accept": "audio/mpeg, */*", "User-Agent": USER_AGENT, "Referer": "https://translate.google.com/"},
        )
        try:
            with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
                data = response.read()
        except Exception as error:
            raise TranslateError("无法连接 Google 语音，请检查网络或代理") from error
        if not data:
            raise TranslateError("Google 语音返回了空音频")
        parts.append(data if index == 0 else _strip_id3(data))
    return b"".join(parts)


def speech_file(text: str, lang: str, slow: bool) -> str:
    os.makedirs(CACHE_DIR, exist_ok=True)
    key = hashlib.sha1(f"{lang}|{int(slow)}|{text}".encode("utf-8")).hexdigest()
    path = os.path.join(CACHE_DIR, f"{key}.mp3")
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        data = fetch_speech(text, lang, slow)
        temporary = path + ".part"
        with open(temporary, "wb") as handle:
            handle.write(data)
        os.replace(temporary, path)
    return path


def prune_cache(max_age_days: int = 7) -> None:
    try:
        cutoff = time.time() - max_age_days * 86400
        for name in os.listdir(CACHE_DIR):
            full = os.path.join(CACHE_DIR, name)
            if os.path.isfile(full) and os.path.getmtime(full) < cutoff:
                os.remove(full)
    except Exception:
        pass


# ── 播放（winmm MCI）──────────────────────────────────────────────────────

_PLAY_LOCK = threading.Lock()
_PLAY_ALIAS = None


def _mci(command: str) -> int:
    return ctypes.windll.winmm.mciSendStringW(command, None, 0, None)


def _mci_error(code: int) -> str:
    buffer = ctypes.create_unicode_buffer(256)
    ctypes.windll.winmm.mciGetErrorStringW(code, buffer, 256)
    return buffer.value or f"MCI error {code}"


def stop_audio() -> None:
    global _PLAY_ALIAS
    with _PLAY_LOCK:
        if _PLAY_ALIAS:
            _mci(f"close {_PLAY_ALIAS}")
            _PLAY_ALIAS = None


def play_mp3(path: str) -> None:
    global _PLAY_ALIAS
    with _PLAY_LOCK:
        if _PLAY_ALIAS:
            _mci(f"close {_PLAY_ALIAS}")
            _PLAY_ALIAS = None
        alias = f"ys{int(time.time() * 1000) % 1000000}"
        code = _mci(f'open "{path}" type mpegvideo alias {alias}')
        if code:
            raise TranslateError(_mci_error(code))
        _PLAY_ALIAS = alias
        code = _mci(f"play {alias}")
        if code:
            _PLAY_ALIAS = None
            raise TranslateError(_mci_error(code))


# ── 界面 ──────────────────────────────────────────────────────────────────


class Picker(tk.Frame):
    """无边框的深色下拉选择器。"""

    def __init__(self, master, choices, current, on_change, width=130):
        super().__init__(master, bg=PANEL, highlightthickness=1, highlightbackground=LINE)
        self.choices = list(choices)
        self.on_change = on_change
        self.current = current
        self.popup = None
        self.width_px = width

        self.label = tk.Label(
            self, text=LANG_LABEL.get(current, current), bg=PANEL, fg=TEXT, font=(FONT, 9), anchor="w"
        )
        self.label.pack(side="left", fill="x", expand=True, padx=(9, 2), pady=4)
        self.caret = tk.Label(self, text="▾", bg=PANEL, fg=DIM, font=(FONT, 8))
        self.caret.pack(side="right", padx=(0, 8))
        for widget in (self, self.label, self.caret):
            widget.configure(cursor="hand2")
            widget.bind("<Button-1>", self.toggle)

    def set_choices(self, choices):
        self.choices = list(choices)

    def set_value(self, value):
        self.current = value
        self.label.configure(text=LANG_LABEL.get(value, value))

    def toggle(self, _event=None):
        if self.popup is not None:
            self._close()
            return
        self._open()

    def _open(self):
        top = tk.Toplevel(self)
        top.overrideredirect(True)
        top.attributes("-topmost", True)
        top.configure(bg=LINE)
        height = min(len(self.choices), 11) * 24 + 4
        x = self.winfo_rootx()
        y = self.winfo_rooty() + self.winfo_height() + 2
        top.geometry(f"{self.width_px + 16}x{height}+{x}+{y}")

        box = tk.Listbox(
            top,
            bg=FIELD,
            fg=TEXT,
            selectbackground=ACCENT,
            selectforeground="#ffffff",
            activestyle="none",
            bd=0,
            highlightthickness=0,
            font=(FONT, 9),
        )
        box.pack(fill="both", expand=True, padx=1, pady=1)
        for code in self.choices:
            box.insert("end", LANG_LABEL.get(code, code))
        if self.current in self.choices:
            index = self.choices.index(self.current)
            box.selection_set(index)
            box.see(index)

        def choose(_event=None):
            selection = box.curselection()
            if selection:
                value = self.choices[selection[0]]
                self.set_value(value)
                self._close()
                self.on_change(value)

        box.bind("<ButtonRelease-1>", choose)
        box.bind("<Return>", choose)
        box.bind("<Escape>", lambda _event: self._close())
        top.bind("<FocusOut>", lambda _event: self.after(120, self._close))
        self.popup = top
        top.after(20, box.focus_force)

    def _close(self):
        if self.popup is not None:
            try:
                self.popup.destroy()
            except Exception:
                pass
            self.popup = None


class App:
    def __init__(self):
        self.config = load_config()
        self.root = tk.Tk()
        self.root.withdraw()
        self.root.title("译声悬浮翻译")
        self.root.overrideredirect(True)
        self.root.attributes("-topmost", True)
        self.root.configure(bg=BG)

        self.queue = queue.Queue()
        self.seq = 0
        self.current = None
        self.slow = bool(self.config.get("slow", False))
        self.source = self.config.get("from", "auto")
        self.target = self.config.get("to", "zh-CN")
        self.hotkey_ok = False
        self.hotkey_label = ""
        self.auto_job = None
        self.speaking = False
        self._drag = None
        self._last_key = None
        self._start_collapsed = bool(self.config.get("collapsed", False))
        self.collapsed = False
        self.cap_dx = int(self.config.get("cap_dx", 22))
        self.cap_dy = int(self.config.get("cap_dy", 108))
        self._harness = None
        self._proc_names = {}
        self._capsule_job = None
        self._cap_drag = None
        self._expanded_pos = None
        self._user_hidden = False

        self._build()
        self._place_window()
        self.root.protocol("WM_DELETE_WINDOW", self.quit)
        self.root.bind("<Escape>", self._on_escape)
        self.root.after(60, self._pump)
        self.root.deiconify()
        self.root.lift()
        self.input.focus_force()
        prune_cache()
        self._start_hotkey()
        if self._start_collapsed:
            self.root.after(80, self._collapse)

    # ── 构建界面 ─────────────────────────────────────────────────────────

    def _build(self):
        root = self.root
        root.configure(padx=0, pady=0)

        # 展开态的全部控件放 self.main，收起成胶囊时整块换掉。
        self.main = tk.Frame(root, bg=BG)
        self.main.pack(fill="both", expand=True)

        header = tk.Frame(self.main, bg=BG, height=34)
        header.pack(fill="x")
        header.pack_propagate(False)

        title = tk.Label(header, text="译声 · 悬浮翻译", bg=BG, fg=TEXT, font=(FONT, 10, "bold"))
        title.pack(side="left", padx=(12, 6))

        close = tk.Label(header, text="✕", bg=BG, fg=DIM, font=(FONT, 10), cursor="hand2")
        close.pack(side="right", padx=(4, 8))
        self.min_label = tk.Label(header, text="—", bg=BG, fg=DIM, font=(FONT, 10), cursor="hand2")
        self.min_label.pack(side="right", padx=(0, 6))
        self.pin_label = tk.Label(header, text="置顶", bg=BG, fg=ACCENT, font=(FONT, 8), cursor="hand2")
        self.pin_label.pack(side="right", padx=(0, 8))

        close.bind("<Button-1>", lambda _event: self.quit())
        close.bind("<Enter>", lambda _event: close.configure(fg=TEXT))
        close.bind("<Leave>", lambda _event: close.configure(fg=DIM))
        self.min_label.bind("<Button-1>", self._collapse)
        self.min_label.bind("<Enter>", lambda _event: self.min_label.configure(fg=TEXT))
        self.min_label.bind("<Leave>", lambda _event: self.min_label.configure(fg=DIM))
        self.pin_label.bind("<Button-1>", self._toggle_topmost)

        for widget in (header, title):
            widget.bind("<Button-1>", self._drag_start)
            widget.bind("<B1-Motion>", self._drag_move)
            widget.bind("<ButtonRelease-1>", self._drag_end)

        languages = tk.Frame(self.main, bg=BG)
        languages.pack(fill="x", padx=12, pady=(2, 8))
        self.source_picker = Picker(languages, SOURCE_LANGS, self.source, self._on_source)
        self.source_picker.pack(side="left")
        swap = tk.Label(languages, text="⇄", bg=BG, fg=DIM, font=(FONT, 11), cursor="hand2")
        swap.pack(side="left", padx=8)
        swap.bind("<Button-1>", lambda _event: self._swap())
        self.target_picker = Picker(languages, TARGET_LANGS, self.target, self._on_target)
        self.target_picker.pack(side="left")

        self.input = tk.Text(
            self.main,
            height=4,
            bg=FIELD,
            fg=TEXT,
            insertbackground=ACCENT,
            bd=0,
            highlightthickness=1,
            highlightbackground=LINE,
            highlightcolor=ACCENT,
            font=(FONT, 11),
            wrap="word",
            padx=10,
            pady=8,
            undo=True,
        )
        self.input.pack(fill="x", padx=12)
        self.input.bind("<<Modified>>", self._on_modified)
        self.input.bind("<Control-Return>", self._on_ctrl_enter)
        self.input.bind("<<Paste>>", self._on_paste)
        self.input.edit_modified(False)

        # 输入框右上角的 ✕：清空输入与结果。
        self.input_clear = tk.Label(
            self.input, text="✕", bg=FIELD, fg=DIM, font=(FONT, 8), cursor="hand2", padx=3, pady=1
        )
        self.input_clear.bind("<Button-1>", lambda _event: self._clear())
        self.input_clear.bind("<Enter>", lambda event: event.widget.configure(fg=TEXT))
        self.input_clear.bind("<Leave>", lambda event: event.widget.configure(fg=DIM))

        meta_row = tk.Frame(self.main, bg=BG)
        meta_row.pack(fill="x", padx=12, pady=(5, 5))
        self.status = tk.Label(meta_row, text="", bg=BG, fg=DIM, font=(FONT, 8), anchor="w")
        self.status.pack(side="left", fill="x", expand=True)
        self.speak_src_button = tk.Label(
            meta_row, text="朗读原文", bg=BG, fg=ACCENT, font=(FONT, 8), cursor="hand2"
        )
        self.speak_src_button.pack(side="right", padx=(8, 0))
        self.speak_dst_button = tk.Label(
            meta_row, text="朗读译文", bg=BG, fg=ACCENT, font=(FONT, 8), cursor="hand2"
        )
        self.speak_dst_button.pack(side="right", padx=(0, 8))
        for button, command in (
            (self.speak_src_button, self.speak_source),
            (self.speak_dst_button, self.speak_target),
        ):
            button.bind("<Button-1>", lambda _event, run=command: run())
            button.bind("<Enter>", lambda event: event.widget.configure(fg=TEXT))
            button.bind("<Leave>", lambda event: event.widget.configure(fg=ACCENT))

        self.result = tk.Text(
            self.main,
            height=9,
            bg=PANEL,
            fg=TEXT,
            bd=0,
            highlightthickness=1,
            highlightbackground=LINE,
            font=(FONT, 11),
            wrap="word",
            padx=10,
            pady=8,
            cursor="arrow",
        )
        self.result.pack(fill="both", expand=True, padx=12)
        self.result.tag_configure("meta", foreground=DIM, font=(FONT, 8, "bold"))
        self.result.tag_configure("src", foreground=TEXT, font=(FONT, 11))
        self.result.tag_configure("romlabel", foreground=DIM, font=(FONT, 8))
        self.result.tag_configure("romaji", foreground=ROM, font=(FONT, 10, "italic"))
        self.result.tag_configure("dst", foreground=TEXT, font=(FONT, 13))
        self.result.tag_configure("placeholder", foreground="#5f6873", font=(FONT, 9))
        self.result.configure(state="disabled")
        self._show_placeholder()

        tools = tk.Frame(self.main, bg=BG)
        tools.pack(fill="x", padx=12, pady=(8, 10))

        self.slow_button = self._flat_button(tools, "慢速", self._toggle_slow, width=6)
        self.slow_button.pack(side="left")
        self._paint_slow()

        self.copy_button = self._flat_button(tools, "复制", self._copy, width=6)
        self.copy_button.pack(side="left", padx=(6, 0))

        self.translate_button = tk.Button(
            tools,
            text="翻译",
            command=self.translate_now,
            bg=ACCENT,
            fg="#ffffff",
            activebackground=ACCENT_DARK,
            activeforeground="#ffffff",
            bd=0,
            relief="flat",
            padx=16,
            pady=4,
            font=(FONT, 9, "bold"),
            cursor="hand2",
        )
        self.translate_button.pack(side="right")

        hint = tk.Label(
            self.main,
            text="粘贴即翻译 · Esc 隐藏",
            bg=BG,
            fg="#6b7280",
            font=(FONT, 8),
            anchor="w",
        )
        hint.pack(fill="x", padx=13, pady=(0, 10))
        self.hint = hint

        # 收起态：透明底上的圆角胶囊。
        self.capsule = tk.Canvas(
            root,
            width=CAPSULE_W,
            height=CAPSULE_H,
            bg=MAGIC,
            bd=0,
            highlightthickness=0,
            cursor="hand2",
        )
        self._draw_capsule(False)
        self.capsule.bind("<Button-1>", self._capsule_press)
        self.capsule.bind("<B1-Motion>", self._capsule_drag)
        self.capsule.bind("<ButtonRelease-1>", self._capsule_release)
        self.capsule.bind("<Enter>", lambda _event: self._draw_capsule(True))
        self.capsule.bind("<Leave>", lambda _event: self._draw_capsule(False))

    def _flat_button(self, master, text, command, width=6):
        return tk.Button(
            master,
            text=text,
            command=command,
            bg=PANEL,
            fg=TEXT,
            activebackground=LINE,
            activeforeground=TEXT,
            bd=0,
            relief="flat",
            width=width,
            pady=4,
            font=(FONT, 9),
            cursor="hand2",
        )

    # ── 窗口位置与外观 ───────────────────────────────────────────────────

    def _place_window(self):
        width, height = 440, 520
        screen_w = self.root.winfo_screenwidth()
        screen_h = self.root.winfo_screenheight()
        # 默认放右上角：右下角常被 DSH 自己的置顶挂件占据。
        x = int(self.config.get("x", screen_w - width - 28))
        y = int(self.config.get("y", 84))
        x = max(0, min(x, screen_w - width))
        y = max(0, min(y, screen_h - height))
        self.root.geometry(f"{width}x{height}+{x}+{y}")

    def _toggle_topmost(self, _event=None):
        topmost = bool(self.root.attributes("-topmost"))
        self.root.attributes("-topmost", not topmost)
        self.pin_label.configure(fg=ACCENT if not topmost else "#6b7280")

    # ── 拖动 ─────────────────────────────────────────────────────────────

    def _drag_start(self, event):
        self._drag = (event.x_root - self.root.winfo_x(), event.y_root - self.root.winfo_y())

    def _drag_move(self, event):
        if not self._drag:
            return
        x = event.x_root - self._drag[0]
        y = event.y_root - self._drag[1]
        self.root.geometry(f"+{x}+{y}")

    def _drag_end(self, _event=None):
        self._drag = None
        self._save_position()

    def _save_position(self):
        if self.collapsed:
            return
        self.config.update({"x": self.root.winfo_x(), "y": self.root.winfo_y()})
        save_config(self.config)

    # ── 收起成胶囊：贴在 Harness 窗口内 ──────────────────────────────────

    def _draw_capsule(self, hover):
        canvas = self.capsule
        canvas.delete("all")
        canvas.create_polygon(
            _round_rect_points(1, 1, CAPSULE_W - 1, CAPSULE_H - 1, 17),
            smooth=True,
            splinesteps=24,
            fill="#31363f" if hover else PANEL,
            outline=LINE,
            width=1,
        )
        canvas.create_oval(13, CAPSULE_H / 2 - 7, 27, CAPSULE_H / 2 + 7, fill=ACCENT, outline="")
        canvas.create_text(
            34, CAPSULE_H / 2, anchor="w", text="译声翻译", fill=TEXT, font=(FONT, 9, "bold")
        )
        canvas.create_text(
            CAPSULE_W - 13, CAPSULE_H / 2, anchor="e", text="▸", fill=DIM, font=(FONT, 9)
        )

    def _collapse(self, _event=None):
        if self.collapsed:
            return
        self._save_position()
        self._expanded_pos = (self.root.winfo_x(), self.root.winfo_y())
        self.collapsed = True
        self._user_hidden = False
        self.config.update({"collapsed": True})
        save_config(self.config)
        self.main.pack_forget()
        try:
            self.root.attributes("-transparentcolor", MAGIC)
        except Exception:
            pass
        self.root.geometry(f"{CAPSULE_W}x{CAPSULE_H}")
        self.capsule.pack(fill="both", expand=True)
        self.root.attributes("-topmost", True)
        self._capsule_tick()

    def _expand(self, _event=None):
        if not self.collapsed:
            return
        self.collapsed = False
        self._user_hidden = False
        self.config.update({"collapsed": False})
        save_config(self.config)
        if self._capsule_job is not None:
            try:
                self.root.after_cancel(self._capsule_job)
            except Exception:
                pass
            self._capsule_job = None
        try:
            self.root.attributes("-transparentcolor", "")
        except Exception:
            pass
        self.capsule.pack_forget()
        self.main.pack(fill="both", expand=True)
        x, y = self._expanded_pos or (self.root.winfo_x(), self.root.winfo_y())
        x = max(0, min(x, self.root.winfo_screenwidth() - 440))
        y = max(0, min(y, self.root.winfo_screenheight() - 520))
        self.root.geometry(f"440x520+{x}+{y}")
        self.root.deiconify()
        self.root.attributes("-topmost", True)
        self.root.lift()
        self.input.focus_set()

    def _capsule_press(self, event):
        self._cap_drag = (event.x_root, event.y_root, self.root.winfo_x(), self.root.winfo_y(), False)

    def _capsule_drag(self, event):
        drag = self._cap_drag
        if not drag:
            return
        dx = event.x_root - drag[0]
        dy = event.y_root - drag[1]
        if abs(dx) > 4 or abs(dy) > 4:
            drag = (drag[0], drag[1], drag[2], drag[3], True)
            self._cap_drag = drag
        self.root.geometry(f"+{drag[2] + dx}+{drag[3] + dy}")

    def _capsule_release(self, _event=None):
        drag = self._cap_drag
        self._cap_drag = None
        if not drag:
            return
        if not drag[4]:
            self._expand()
            return
        hwnd = self._harness_hwnd()
        if hwnd:
            left, top, right, bottom = self._harness_rect(hwnd)
            self.cap_dx = max(4, right - self.root.winfo_x() - CAPSULE_W)
            self.cap_dy = max(4, bottom - self.root.winfo_y() - CAPSULE_H)
            self.config.update({"cap_dx": self.cap_dx, "cap_dy": self.cap_dy})
            save_config(self.config)

    def _capsule_tick(self):
        self._capsule_job = None
        if not self.collapsed:
            return
        hwnd = self._harness_hwnd()
        show = True
        if hwnd:
            user32 = ctypes.windll.user32
            show = not user32.IsIconic(hwnd)
            if show:
                left, top, right, bottom = self._harness_rect(hwnd)
                x = right - CAPSULE_W - self.cap_dx
                y = bottom - CAPSULE_H - self.cap_dy
                x = max(left + 4, min(x, right - CAPSULE_W - 4))
                y = max(top + 4, min(y, bottom - CAPSULE_H - 4))
                self.root.geometry(f"+{x}+{y}")
        else:
            self.root.geometry(
                f"+{self.root.winfo_screenwidth() - CAPSULE_W - 24}"
                f"+{self.root.winfo_screenheight() - CAPSULE_H - 80}"
            )
        if self._user_hidden:
            show = False
        if show and self.root.state() == "withdrawn":
            self.root.deiconify()
            self.root.attributes("-topmost", True)
        elif not show and self.root.state() != "withdrawn":
            self.root.withdraw()
        self._capsule_job = self.root.after(350, self._capsule_tick)

    def _harness_hwnd(self):
        user32 = ctypes.windll.user32
        if self._harness and user32.IsWindow(self._harness):
            return self._harness
        self._harness = None
        best = {"hwnd": None, "area": 0}
        callback_type = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)

        def visit(hwnd, _param):
            if not user32.IsWindowVisible(hwnd):
                return True
            if user32.GetWindow(hwnd, 4):  # 跳过被拥有的对话框/工具窗
                return True
            pid = wt.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if not pid.value or pid.value == os.getpid():
                return True
            if self._process_name(pid.value) != HARNESS_PROCESS:
                return True
            rect = wt.RECT()
            user32.GetWindowRect(hwnd, ctypes.byref(rect))
            width = rect.right - rect.left
            height = rect.bottom - rect.top
            if width < 600 or height < 400:
                return True
            area = width * height
            if area > best["area"]:
                best["hwnd"] = hwnd
                best["area"] = area
            return True

        try:
            user32.EnumWindows(callback_type(visit), 0)
        except Exception:
            pass
        self._harness = best["hwnd"]
        return self._harness

    def _harness_rect(self, hwnd):
        user32 = ctypes.windll.user32
        rect = wt.RECT()
        user32.GetClientRect(hwnd, ctypes.byref(rect))
        origin = wt.POINT(0, 0)
        user32.ClientToScreen(hwnd, ctypes.byref(origin))
        return origin.x, origin.y, origin.x + (rect.right - rect.left), origin.y + (rect.bottom - rect.top)

    def _process_name(self, pid):
        if pid in self._proc_names:
            return self._proc_names[pid]
        name = ""
        try:
            kernel32 = ctypes.windll.kernel32
            handle = kernel32.OpenProcess(0x1000, False, pid)  # QUERY_LIMITED_INFORMATION
            if handle:
                try:
                    buffer = ctypes.create_unicode_buffer(1024)
                    size = wt.DWORD(1024)
                    if kernel32.QueryFullProcessImageNameW(handle, 0, buffer, ctypes.byref(size)):
                        name = os.path.basename(buffer.value)
                finally:
                    kernel32.CloseHandle(handle)
        except Exception:
            name = ""
        self._proc_names[pid] = name
        return name

    # ── 语言 ─────────────────────────────────────────────────────────────

    def _on_source(self, value):
        self.source = value
        self.config["from"] = value
        save_config(self.config)
        self.translate_now(auto=True)

    def _on_target(self, value):
        self.target = value
        self.config["to"] = value
        save_config(self.config)
        self.translate_now(auto=True)

    def _swap(self):
        source = self.source
        target = self.target
        current = self.current
        if source == "auto":
            if not current or current.get("source") == "auto":
                return
            source = current["source"]
        text = self.input.get("1.0", "end-1c").strip()
        translated = current["translation"] if current else ""
        self.source, self.target = target, source
        self.source_picker.set_value(target)
        self.target_picker.set_value(source)
        self.config.update({"from": target, "to": source})
        save_config(self.config)
        if translated:
            self._set_input(translated)
            self.translate_now()
        elif text:
            self.translate_now()

    # ── 输入与自动翻译 ───────────────────────────────────────────────────

    def _set_input(self, value):
        self.input.delete("1.0", "end")
        self.input.insert("1.0", value)
        self.input.edit_modified(False)
        self._sync_clear_button()

    def _sync_clear_button(self):
        if self.input.get("1.0", "end-1c").strip():
            self.input_clear.place(relx=1.0, x=-7, y=6, anchor="ne")
            self.input_clear.lift()
        else:
            self.input_clear.place_forget()

    def _on_modified(self, _event=None):
        if not self.input.edit_modified():
            return
        self.input.edit_modified(False)
        self._sync_clear_button()
        if not self.input.get("1.0", "end-1c").strip():
            self.current = None
            self._last_key = None
            self._show_placeholder()
            return
        self._schedule_auto()

    def _on_ctrl_enter(self, _event=None):
        self.translate_now()
        return "break"

    def _on_paste(self, _event=None):
        # 类绑定完成粘贴后立刻翻译；900ms 的防抖会因为 key 相同而被去重。
        self.root.after(80, lambda: self.translate_now(auto=True))

    def _schedule_auto(self, delay=900):
        if self.auto_job is not None:
            try:
                self.root.after_cancel(self.auto_job)
            except Exception:
                pass
        self.auto_job = self.root.after(delay, lambda: self.translate_now(auto=True))

    # ── 翻译 ─────────────────────────────────────────────────────────────

    def translate_now(self, auto=False):
        text = self.input.get("1.0", "end-1c").strip()
        if not text:
            if not auto:
                self._status("先输入或粘贴要翻译的内容")
            return
        if len(text) > MAX_TRANSLATE_CHARS:
            self._status(f"一次最多翻译 {MAX_TRANSLATE_CHARS} 个字符", error=True)
            return
        key = (self.source, self.target, text)
        if auto and key == self._last_key:
            return
        self._last_key = key
        self.seq += 1
        seq = self.seq
        self._status("翻译中…")
        try:
            self.translate_button.configure(state="disabled", text="翻译中…")
        except Exception:
            pass
        threading.Thread(
            target=self._translate_worker, args=(text, self.source, self.target, seq), daemon=True
        ).start()

    def _translate_worker(self, text, source, target, seq):
        started = time.time()
        try:
            data = translate_text(text, source, target)
            data["_elapsed"] = int((time.time() - started) * 1000)
            self.queue.put(("result", (seq, data)))
        except Exception as error:
            self.queue.put(("error", (seq, str(error))))

    def _show_placeholder(self):
        self.result.configure(state="normal")
        self.result.delete("1.0", "end")
        self.result.insert("end", "粘贴或输入句子，译文与罗马音会显示在这里。", "placeholder")
        self.result.configure(state="disabled")

    def _render(self, data):
        self.current = data
        result = self.result
        result.configure(state="normal")
        result.delete("1.0", "end")

        label = LANG_LABEL.get(data["source"], data["source"])
        result.insert("end", label + (" · 自动检测" if data.get("detected") else "") + "\n", "meta")
        result.insert("end", data["sourceText"] + "\n", "src")
        if data.get("romanization"):
            result.insert("end", "罗马音  ", "romlabel")
            result.insert("end", data["romanization"] + "\n", "romaji")
        result.insert("end", "\n")
        result.insert("end", LANG_LABEL.get(data["to"], data["to"]) + "\n", "meta")
        result.insert("end", data["translation"], "dst")
        if data.get("targetRomanization"):
            prefix = "拼音  " if str(data["to"]).startswith("zh") else "罗马音  "
            result.insert("end", "\n" + prefix, "romlabel")
            result.insert("end", data["targetRomanization"], "romaji")
        result.configure(state="disabled")
        self._status(f"完成 · {data.get('_elapsed', 0)}ms")

    # ── 朗读与工具 ───────────────────────────────────────────────────────

    def _toggle_slow(self):
        self.slow = not self.slow
        self.config["slow"] = self.slow
        save_config(self.config)
        self._paint_slow()

    def _paint_slow(self):
        if self.slow:
            self.slow_button.configure(bg=ACCENT, fg="#ffffff", activebackground=ACCENT_DARK)
        else:
            self.slow_button.configure(bg=PANEL, fg=TEXT, activebackground=LINE)

    def speak_source(self):
        self._speak("src")

    def speak_target(self):
        self._speak("dst")

    def _speak(self, which):
        data = self.current
        if not data:
            self._status("还没有可朗读的内容")
            return
        text = data["sourceText"] if which == "src" else data["translation"]
        lang = data["source"] if which == "src" else data["to"]
        if not text or not lang or lang == "auto":
            self._status("这段内容没有可用的语言")
            return
        if len(text) > MAX_SPEECH_CHARS:
            self._status(f"文字太长，单次朗读最多 {MAX_SPEECH_CHARS} 字", error=True)
            return
        self._status("正在获取发音…")
        threading.Thread(target=self._speech_worker, args=(text, lang, self.slow), daemon=True).start()

    def _speech_worker(self, text, lang, slow):
        try:
            path = speech_file(text, lang, slow)
            play_mp3(path)
            self.queue.put(("status", "正在播放…"))
        except Exception as error:
            self.queue.put(("status", str(error)))

    def _copy(self):
        text = self.current["translation"] if self.current else ""
        if not text:
            self._status("还没有译文可以复制")
            return
        try:
            self.root.clipboard_clear()
            self.root.clipboard_append(text)
            self._status("已复制译文")
        except Exception:
            self._status("复制失败", error=True)

    def _clear(self):
        stop_audio()
        self._set_input("")
        self.current = None
        self._last_key = None
        self._show_placeholder()
        self._status("粘贴或输入句子开始翻译")

    def _status(self, message, error=False):
        self.status.configure(text=message, fg=ERR if error else DIM)

    # ── 快捷键 ───────────────────────────────────────────────────────────

    def _start_hotkey(self):
        def loop():
            user32 = ctypes.windll.user32
            try:
                user32.RegisterHotKey.argtypes = [wt.HWND, ctypes.c_int, ctypes.c_uint, ctypes.c_uint]
                user32.RegisterHotKey.restype = wt.BOOL
            except Exception:
                pass
            chosen = None
            for mods, vk, name in HOTKEY_CANDIDATES:
                if user32.RegisterHotKey(wt.HWND(0), 1, mods | 0x4000, vk):
                    chosen = name
                    break
            self.queue.put(("hotkey", chosen))
            if chosen is None:
                return
            message = wt.MSG()
            while True:
                if user32.GetMessageW(ctypes.byref(message), None, 0, 0) in (0, -1):
                    break
                if message.message == 0x0312:
                    self.queue.put(("toggle", None))

        threading.Thread(target=loop, daemon=True).start()

    def _toggle_window(self):
        if self.root.state() == "withdrawn":
            self._user_hidden = False
            self.root.deiconify()
            self.root.attributes("-topmost", True)
            self.root.lift()
            if not self.collapsed:
                self.input.focus_force()
        else:
            self._user_hidden = True
            self.root.withdraw()

    def _on_escape(self, _event=None):
        if self.collapsed:
            self._expand()
            return
        if self.hotkey_ok:
            self._user_hidden = True
            self.root.withdraw()
        else:
            self._status("快捷键不可用，关闭窗口请点右上角 ✕")

    # ── 事件泵 ───────────────────────────────────────────────────────────

    def _pump(self):
        try:
            while True:
                kind, payload = self.queue.get_nowait()
                if kind == "result":
                    seq, data = payload
                    if seq == self.seq:
                        self._render(data)
                        try:
                            self.translate_button.configure(state="normal", text="翻译")
                        except Exception:
                            pass
                elif kind == "error":
                    seq, message = payload
                    if seq == self.seq:
                        self._status(message, error=True)
                        try:
                            self.translate_button.configure(state="normal", text="翻译")
                        except Exception:
                            pass
                elif kind == "status":
                    self._status(payload)
                elif kind == "hotkey":
                    if payload:
                        self.hotkey_ok = True
                        self.hotkey_label = payload
                        self.hint.configure(
                            text=f"粘贴即翻译 · {payload} 显示/隐藏 · Esc 隐藏", fg="#6b7280"
                        )
                    else:
                        self.hotkey_ok = False
                        self.hint.configure(
                            text="快捷键被占用：Esc 不再隐藏，关闭窗口请点 ✕", fg="#b98a4a"
                        )
                elif kind == "toggle":
                    self._toggle_window()
        except queue.Empty:
            pass
        self.root.after(60, self._pump)

    # ── 退出 ─────────────────────────────────────────────────────────────

    def quit(self):
        self._save_position()
        if self._capsule_job is not None:
            try:
                self.root.after_cancel(self._capsule_job)
            except Exception:
                pass
        stop_audio()
        try:
            self.root.destroy()
        except Exception:
            pass

    def run(self):
        self.root.mainloop()


def main():
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass
    try:
        App().run()
    except Exception:
        import traceback

        detail = traceback.format_exc()
        try:
            from tkinter import messagebox

            messagebox.showerror("译声悬浮翻译", "启动失败：\n" + detail)
        except Exception:
            sys.stderr.write(detail)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
