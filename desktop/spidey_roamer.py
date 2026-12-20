"""
Spidey Desktop Roamer — Native transparent always-on-top Windows overlay.

Floats the original glossy-black long-legged spider (silk thread, teal knee webs,
2-bone IK gait) above PowerPoint, Adobe Acrobat, PDF viewers, VS Code, Chrome,
or any desktop window with true OS click-through via Win32 ctypes.

Zero external dependencies: uses Python stdlib (tkinter + ctypes + math).
"""

from __future__ import annotations

import ctypes
import math
import random
import sys
import time
import tkinter as tk

# ---------- Win32 helpers (safe fallback on non-Windows) ----------
IS_WIN = sys.platform == "win32"

if IS_WIN:
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)  # Per-monitor DPI aware
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass

    user32 = ctypes.windll.user32
    GWL_EXSTYLE = -20
    WS_EX_LAYERED = 0x00080000
    WS_EX_TRANSPARENT = 0x00000020
    WS_EX_TOOLWINDOW = 0x00000080
    WS_EX_TOPMOST = 0x00000008
    WS_EX_NOACTIVATE = 0x08000000

    VK_CONTROL = 0x11
    VK_MENU = 0x12  # Alt
    VK_P = 0x50
    VK_M = 0x4D
    VK_C = 0x43
    VK_Q = 0x51

    class POINT(ctypes.Structure):
        _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

    def get_cursor_pos() -> tuple[float, float]:
        pt = POINT()
        user32.GetCursorPos(ctypes.byref(pt))
        return float(pt.x), float(pt.y)

    def key_down(vk: int) -> bool:
        return bool(user32.GetAsyncKeyState(vk) & 0x8000)

    def make_click_through(hwnd: int) -> None:
        style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        style |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE
        user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)

    def make_tool_topmost(hwnd: int) -> None:
        style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        style |= WS_EX_TOOLWINDOW | WS_EX_TOPMOST
        user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)
else:
    def get_cursor_pos() -> tuple[float, float]:
        return (400.0, 300.0)

    def key_down(_vk: int) -> bool:
        return False

    def make_click_through(_hwnd: int) -> None:
        pass

    def make_tool_topmost(_hwnd: int) -> None:
        pass


# ---------- Math helpers ----------
def clamp(v: float, a: float, b: float) -> float:
    return a if v < a else (b if v > b else v)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def ease(t: float) -> float:
    return 2 * t * t if t < 0.5 else 1 - ((-2 * t + 2) ** 2) / 2


DEG = math.pi / 180.0
LEG_DEFS = [
    {"hf": 0.12, "hs": 0.13, "rf": 0.60, "rs": 0.72, "pole": 18},
    {"hf": 0.05, "hs": 0.17, "rf": 0.20, "rs": 0.98, "pole": 58},
    {"hf": -0.03, "hs": 0.17, "rf": -0.20, "rs": 0.98, "pole": 124},
    {"hf": -0.10, "hs": 0.13, "rf": -0.56, "rs": 0.76, "pole": 166},
]


# ---------- Original Spidey spider (ported from src/spider/Spider.ts) ----------
class Leg:
    def __init__(self, d: dict, side: int, idx: int) -> None:
        self.d = d
        self.side = side
        self.idx = idx
        self.group = (idx + (1 if side > 0 else 0)) % 2
        self.hx = self.hy = self.fx = self.fy = self.kx = self.ky = 0.0
        self.stepping = False
        self.t = 0.0
        self.dur = 0.1
        self.sx = self.sy = self.jx = self.jy = self.lift = 0.0


class Spider:
    def __init__(self, lh: float, x: float, y: float) -> None:
        self.x = x
        self.y = y
        self.vx = 0.0
        self.vy = 0.0
        self.heading = -math.pi / 2
        self.speed = 0.0
        self.sx = 0.0
        self.sy = 0.0
        self.has_smooth = False
        self.anchor_x = x
        self.last_group = 1
        self.since_stop = 99.0
        self.set_lh(lh)
        self.legs: list[Leg] = []
        for side in (-1, 1):
            for idx, d in enumerate(LEG_DEFS):
                self.legs.append(Leg(d, side, idx))
        self.place_hips()
        for g in self.legs:
            g.fx, g.fy = self.rest(g)
        self.solve()

    def set_lh(self, lh: float) -> None:
        self.L = lh * 0.85
        self.R = 3.5 * self.L
        self.thigh = 0.70 * self.R
        self.shin = 0.66 * self.R

    def update(self, dt_in: float, target: tuple[float, float] | None, speed_setting: float) -> None:
        dt = max(dt_in, 1e-4)
        s = clamp(speed_setting, 0.0, 1.0)
        if target is not None:
            tx, ty = target
            if not self.has_smooth:
                self.sx, self.sy = self.x, self.y
                self.has_smooth = True
            a = 1.0 - math.exp(-dt / lerp(0.12, 0.035, s))
            self.sx += (tx - self.sx) * a
            self.sy += (ty - self.sy) * a
            w = lerp(3.2, 11.0, s)
            n = max(1, math.ceil(dt / (1.0 / 120.0)))
            h = dt / n
            for _ in range(n):
                ax = w * w * (self.sx - self.x) - 2 * w * self.vx
                ay = w * w * (self.sy - self.y) - 2 * w * self.vy
                self.vx += ax * h
                self.vy += ay * h
                self.x += self.vx * h
                self.y += self.vy * h
            sp = math.hypot(self.vx, self.vy)
            mx = lerp(380.0, 1300.0, s)
            if sp > mx:
                self.vx *= mx / sp
                self.vy *= mx / sp
            if math.hypot(self.sx - self.x, self.sy - self.y) < 0.75 and sp < 6.0:
                self.vx = self.vy = 0.0
        else:
            self.has_smooth = False
            k = math.exp(-9.0 * dt)
            self.vx *= k
            self.vy *= k
            if math.hypot(self.vx, self.vy) < 4.0:
                self.vx = self.vy = 0.0
            self.x += self.vx * dt
            self.y += self.vy * dt

        self.speed = math.hypot(self.vx, self.vy)
        if self.speed > 25.0:
            want = math.atan2(self.vy, self.vx)
            d = math.atan2(math.sin(want - self.heading), math.cos(want - self.heading))
            self.heading += d * (1.0 - math.exp(-lerp(5.0, 13.0, clamp(self.speed / 420.0, 0.0, 1.0)) * dt))
        self.anchor_x += (self.x - self.anchor_x) * (1.0 - math.exp(-dt / 0.3))
        self.since_stop = 0.0 if self.speed > 8.0 else self.since_stop + dt
        self.place_hips()
        self.gait(dt)
        self.solve()

    def place_hips(self) -> None:
        c, s, L = math.cos(self.heading), math.sin(self.heading), self.L
        for g in self.legs:
            f = g.d["hf"] * L
            r = g.d["hs"] * L * g.side
            g.hx = self.x + c * f - s * r
            g.hy = self.y + s * f + c * r

    def rest(self, g: Leg) -> tuple[float, float]:
        c, s, R = math.cos(self.heading), math.sin(self.heading), self.R
        f = g.d["rf"] * R
        r = g.d["rs"] * R * g.side
        return self.x + c * f - s * r, self.y + s * f + c * r

    def base_dur(self) -> float:
        return lerp(0.17, 0.062, math.pow(clamp(self.speed / 800.0, 0.0, 1.0), 0.7))

    def leg_target(self, g: Leg, dur: float, jitter: bool) -> tuple[float, float]:
        R = self.R
        reach = self.thigh + self.shin
        rx, ry = self.rest(g)
        lx = self.vx * (dur * 0.6 + 0.05)
        ly = self.vy * (dur * 0.6 + 0.05)
        ll = math.hypot(lx, ly)
        cap = 0.45 * R
        if ll > cap:
            lx *= cap / ll
            ly *= cap / ll
        tx = rx + lx + (g.jx if jitter else 0.0)
        ty = ry + ly + (g.jy if jitter else 0.0)
        dx, dy = tx - g.hx, ty - g.hy
        d = math.hypot(dx, dy)
        mx = 0.9 * reach
        if d > mx and d > 0:
            tx = g.hx + dx * mx / d
            ty = g.hy + dy * mx / d
        return tx, ty

    def start_step(self, g: Leg) -> None:
        g.stepping = True
        g.t = 0.0
        g.sx, g.sy = g.fx, g.fy
        g.dur = self.base_dur() * (0.9 + 0.2 * random.random())
        g.jx = (random.random() * 2 - 1) * 0.05 * self.R
        g.jy = (random.random() * 2 - 1) * 0.05 * self.R

    def gait(self, dt: float) -> None:
        R = self.R
        reach = self.thigh + self.shin
        any_step = False
        for g in self.legs:
            if not g.stepping:
                continue
            g.t += dt / g.dur
            tx, ty = self.leg_target(g, g.dur, True)
            if g.t >= 1.0:
                g.fx, g.fy = tx, ty
                g.stepping = False
                g.lift = 0.0
                continue
            any_step = True
            e = ease(g.t)
            arc = math.sin(math.pi * g.t)
            px = lerp(g.sx, tx, e)
            py = lerp(g.sy, ty, e)
            ox, oy = px - g.hx, py - g.hy
            ol = math.hypot(ox, oy) or 1.0
            px += (ox / ol) * arc * 0.09 * R
            py += (oy / ol) * arc * 0.09 * R - arc * 0.05 * R
            g.fx, g.fy, g.lift = px, py, arc

        if not any_step:
            moving = self.speed > 8.0
            thr = (0.3 if moving else (0.1 if self.since_stop < 0.9 else 0.3)) * R
            bd = self.base_dur()
            need = [0.0, 0.0]
            for g in self.legs:
                tx, ty = self.leg_target(g, bd, False)
                need[g.group] = max(need[g.group], math.hypot(tx - g.fx, ty - g.fy) / thr)
            other = 1 - self.last_group
            start = other if need[other] >= 1.0 else (self.last_group if need[self.last_group] >= 1.15 else -1)
            if start >= 0:
                for g in self.legs:
                    if g.group != start:
                        continue
                    tx, ty = self.leg_target(g, bd, False)
                    if math.hypot(tx - g.fx, ty - g.fy) >= 0.3 * thr:
                        self.start_step(g)
                self.last_group = start

        for g in self.legs:
            if not g.stepping and math.hypot(g.fx - g.hx, g.fy - g.hy) > 0.985 * reach:
                self.start_step(g)

    def solve(self) -> None:
        a, b = self.thigh, self.shin
        for g in self.legs:
            dx, dy = g.fx - g.hx, g.fy - g.hy
            d = clamp(math.hypot(dx, dy), abs(a - b) + 1e-3, (a + b) * 0.9995)
            base = math.atan2(dy, dx)
            A = math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1.0, 1.0))
            pole = self.heading + g.side * g.d["pole"] * DEG
            px, py = math.cos(pole), math.sin(pole)
            k1x, k1y = math.cos(base + A) * a, math.sin(base + A) * a
            k2x, k2y = math.cos(base - A) * a, math.sin(base - A) * a
            if k1x * px + k1y * py >= k2x * px + k2y * py:
                g.kx, g.ky = g.hx + k1x, g.hy + k1y
            else:
                g.kx, g.ky = g.hx + k2x, g.hy + k2y

    def draw(self, canvas: tk.Canvas, tag: str = "spider") -> None:
        L = self.L
        c, s = math.cos(self.heading), math.sin(self.heading)

        def at(f: float, sd: float) -> tuple[float, float]:
            return self.x + c * f * L - s * sd * L, self.y + s * f * L + c * sd * L

        def rot_poly(cx: float, cy: float, rx: float, ry: float, steps: int = 18) -> list[float]:
            pts: list[float] = []
            for i in range(steps):
                ang = (2 * math.pi * i) / steps
                lx, ly = rx * math.cos(ang), ry * math.sin(ang)
                pts.append(cx + c * lx - s * ly)
                pts.append(cy + s * lx + c * ly)
            return pts

        abx, aby = at(-0.86, 0.0)

        # 1. silk thread from top of screen
        mx = self.anchor_x
        my = aby * 0.6
        canvas.create_line(
            self.anchor_x, 0, mx, my, abx, aby,
            smooth=True, fill="#383430", width=1, tags=tag,
        )

        # 2. subtle teal knee-web lines
        for g in self.legs:
            canvas.create_line(self.x, self.y, g.kx, g.ky, fill="#4ea8a2", width=1, tags=tag)
        for i in (0, 4):
            for k in range(3):
                p, q = self.legs[i + k], self.legs[i + k + 1]
                canvas.create_line(p.kx, p.ky, q.kx, q.ky, fill="#4ea8a2", width=1, tags=tag)

        # 3. legs & joint dots
        for g in self.legs:
            canvas.create_line(
                g.hx, g.hy, g.kx, g.ky, g.fx, g.fy,
                fill="#5b5b5b", width=1.8, capstyle=tk.ROUND, joinstyle=tk.ROUND, tags=tag,
            )
            canvas.create_oval(g.kx - 2.2, g.ky - 2.2, g.kx + 2.2, g.ky + 2.2, fill="#606060", outline="", tags=tag)
            r = 2.1 + 0.65 * g.lift
            canvas.create_oval(g.fx - r, g.fy - r, g.fx + r, g.fy + r, fill="#606060", outline="", tags=tag)

        # 4. pedipalps
        for sd in (-1, 1):
            p0 = at(0.40, 0.08 * sd)
            p1 = at(0.56, 0.15 * sd)
            p2 = at(0.68, 0.12 * sd)
            canvas.create_line(
                p0[0], p0[1], p1[0], p1[1], p2[0], p2[1],
                fill="#1c1c1c", width=1.8, capstyle=tk.ROUND, joinstyle=tk.ROUND, tags=tag,
            )

        # 5. abdomen (glossy dark body)
        canvas.create_polygon(rot_poly(abx, aby, 0.95 * L, 0.40 * L), fill="#121213", outline="#050505", width=1, tags=tag)
        # Subtle fixed top-left specular sheen
        hx, hy = abx - 0.30 * L, aby - 0.16 * L
        canvas.create_polygon(rot_poly(hx, hy, 0.34 * L, 0.14 * L, 12), fill="#4b4b50", outline="", tags=tag)

        # 6. head
        hdx, hdy = at(0.16, 0.0)
        canvas.create_polygon(rot_poly(hdx, hdy, 0.30 * L, 0.26 * L, 14), fill="#141415", outline="", tags=tag)


# ---------- Desktop Roamer App ----------
CHROMA = "#ff00fe"  # Magenta color-key made 100% transparent by Windows
MARKER_COLORS = {
    "pink": "#ff6996",
    "cyan": "#5ce1d6",
    "yellow": "#ffd21f",
    "orange": "#f47a49",
}
SIZE_LH = {"S": 18, "M": 24, "L": 31}

# Zine Blend palette for floating dock
CREAM = "#fffaf0"
SOFT = "#ebe1cc"
INK = "#171311"
CRIMSON = "#c21f1d"
ZAP = "#ffd21f"


class DesktopRoamerApp:
    def __init__(self) -> None:
        self.root = tk.Tk()
        self.root.title("Spidey Roamer Overlay")
        self.sw = self.root.winfo_screenwidth()
        self.sh = self.root.winfo_screenheight()

        # Full-screen transparent always-on-top click-through canvas window
        self.root.overrideredirect(True)
        self.root.geometry(f"{self.sw}x{self.sh}+0+0")
        self.root.attributes("-topmost", True)
        self.root.config(bg=CHROMA)
        if IS_WIN:
            self.root.wm_attributes("-transparentcolor", CHROMA)

        self.canvas = tk.Canvas(self.root, width=self.sw, height=self.sh, bg=CHROMA, highlightthickness=0, bd=0)
        self.canvas.pack(fill=tk.BOTH, expand=True)

        # State
        self.speed = 0.56
        self.size_key = "M"
        self.paused = False
        self.auto_mode = False
        self.mark_mode = False
        self.marker_color = "yellow"
        self.collapsed = False
        self.mark_ids: list[int] = []
        self.last_mark_pos: tuple[float, float] | None = None
        self.auto_phase = 0.0
        self.hotkey_lock: dict[str, bool] = {}

        self.spider = Spider(SIZE_LH[self.size_key], self.sw * 0.5, self.sh * 0.35)

        # Apply OS-level click-through after window is realized
        self.root.update_idletasks()
        if IS_WIN:
            try:
                hwnd = ctypes.windll.user32.GetParent(self.root.winfo_id()) or self.root.winfo_id()
                if hwnd:
                    make_click_through(hwnd)
            except Exception:
                pass

        # Build separate floating Zine control dock (clickable, draggable, topmost)
        self._build_dock()

        self.last_ts = time.perf_counter()
        self.tick()

    def _build_dock(self) -> None:
        self.dock = tk.Toplevel(self.root)
        self.dock.title("Spidey Dock")
        self.dock.overrideredirect(True)
        self.dock.attributes("-topmost", True)
        self.dock.config(bg=INK)

        # Bottom-right default position
        self.dock_x = max(16, self.sw - 520)
        self.dock_y = max(16, self.sh - 96)
        self.dock.geometry(f"+{self.dock_x}+{self.dock_y}")

        self.outer = tk.Frame(self.dock, bg=INK, padx=2, pady=2)
        self.outer.pack()

        # Expanded bar
        self.bar = tk.Frame(self.outer, bg=CREAM, padx=8, pady=6)
        self.bar.pack()

        # Drag handle / Brand
        self.handle = tk.Label(
            self.bar, text="● SPIDEY", bg=CREAM, fg=CRIMSON,
            font=("Consolas", 10, "bold"), cursor="fleur", padx=4,
        )
        self.handle.pack(side=tk.LEFT, padx=(0, 6))
        for w in (self.handle, self.bar):
            w.bind("<Button-1>", self._drag_start)
            w.bind("<B1-Motion>", self._drag_move)

        def mk_btn(text: str, cmd, bg: str = CREAM, fg: str = INK, padx: int = 7) -> tk.Button:
            b = tk.Button(
                self.bar, text=text, command=cmd, bg=bg, fg=fg,
                activebackground=ZAP, activeforeground=INK,
                relief=tk.SOLID, bd=1, font=("Consolas", 9, "bold"),
                padx=padx, pady=2, cursor="hand2",
            )
            b.pack(side=tk.LEFT, padx=2)
            return b

        self.mode_btn = mk_btn("Follow", self.toggle_mode, bg=CREAM)
        self.pause_btn = mk_btn("Pause", self.toggle_pause, bg=CREAM)
        self.mark_btn = mk_btn("Mark", self.toggle_mark, bg=CREAM)

        # Swatch dots
        self.swatch_btns: dict[str, tk.Button] = {}
        for name, hex_col in MARKER_COLORS.items():
            sb = tk.Button(
                self.bar, text="", width=2, bg=hex_col, activebackground=hex_col,
                relief=tk.SOLID, bd=(2 if name == self.marker_color else 1),
                cursor="hand2", command=lambda n=name: self.set_marker(n),
            )
            sb.pack(side=tk.LEFT, padx=1)
            self.swatch_btns[name] = sb

        # Speed slider
        self.spd_var = tk.DoubleVar(value=self.speed * 100)
        spd = tk.Scale(
            self.bar, from_=10, to=100, orient=tk.HORIZONTAL, showvalue=False,
            length=60, width=8, sliderlength=12, bg=CREAM, troughcolor=SOFT,
            highlightthickness=0, bd=0, variable=self.spd_var,
            command=lambda v: setattr(self, "speed", float(v) / 100.0),
        )
        spd.pack(side=tk.LEFT, padx=4)

        self.size_btn = mk_btn(f"Sz:{self.size_key}", self.cycle_size, bg=SOFT, padx=5)
        mk_btn("Undo", self.undo_mark, bg=CREAM, padx=5)
        mk_btn("Clr", self.clear_marks, bg=CREAM, padx=5)
        mk_btn("–", self.toggle_collapse, bg=SOFT, padx=6)
        mk_btn("✕", self.quit, bg=CRIMSON, fg=CREAM, padx=6)

        # Collapsed mini pill
        self.pill = tk.Button(
            self.outer, text="● SPIDEY +", command=self.toggle_collapse,
            bg=INK, fg=ZAP, activebackground=CRIMSON, activeforeground=CREAM,
            relief=tk.FLAT, font=("Consolas", 9, "bold"), padx=10, pady=5, cursor="hand2",
        )
        self.pill.bind("<Button-3>", self._drag_start)
        self.pill.bind("<B3-Motion>", self._drag_move)

        self.dock.update_idletasks()
        if IS_WIN:
            try:
                dhwnd = ctypes.windll.user32.GetParent(self.dock.winfo_id()) or self.dock.winfo_id()
                if dhwnd:
                    make_tool_topmost(dhwnd)
            except Exception:
                pass

    def _drag_start(self, e: tk.Event) -> None:
        self._dx = e.x_root - self.dock.winfo_x()
        self._dy = e.y_root - self.dock.winfo_y()

    def _drag_move(self, e: tk.Event) -> None:
        nx = int(clamp(e.x_root - self._dx, 4, self.sw - 80))
        ny = int(clamp(e.y_root - self._dy, 4, self.sh - 40))
        self.dock.geometry(f"+{nx}+{ny}")

    def toggle_mode(self) -> None:
        self.auto_mode = not self.auto_mode
        self.mode_btn.config(text="Auto" if self.auto_mode else "Follow", bg=ZAP if self.auto_mode else CREAM)

    def toggle_pause(self) -> None:
        self.paused = not self.paused
        self.pause_btn.config(text="Resume" if self.paused else "Pause", bg=ZAP if self.paused else CREAM)

    def toggle_mark(self) -> None:
        self.mark_mode = not self.mark_mode
        self.last_mark_pos = None
        self.mark_btn.config(bg=MARKER_COLORS[self.marker_color] if self.mark_mode else CREAM)

    def set_marker(self, name: str) -> None:
        self.marker_color = name
        for k, b in self.swatch_btns.items():
            b.config(bd=2 if k == name else 1)
        if self.mark_mode:
            self.mark_btn.config(bg=MARKER_COLORS[name])

    def cycle_size(self) -> None:
        order = ["S", "M", "L"]
        self.size_key = order[(order.index(self.size_key) + 1) % len(order)]
        self.spider.set_lh(SIZE_LH[self.size_key])
        self.size_btn.config(text=f"Sz:{self.size_key}")

    def undo_mark(self) -> None:
        if self.mark_ids:
            self.canvas.delete(self.mark_ids.pop())

    def clear_marks(self) -> None:
        self.canvas.delete("mark")
        self.mark_ids.clear()
        self.last_mark_pos = None

    def toggle_collapse(self) -> None:
        self.collapsed = not self.collapsed
        if self.collapsed:
            self.bar.pack_forget()
            self.pill.pack()
        else:
            self.pill.pack_forget()
            self.bar.pack()

    def _drop_mark(self, x: float, y: float) -> None:
        if self.last_mark_pos is not None:
            if math.hypot(x - self.last_mark_pos[0], y - self.last_mark_pos[1]) < 46:
                return
        self.last_mark_pos = (x, y)
        col = MARKER_COLORS[self.marker_color]
        # Crisp hollow highlight box (stays readable over slides/PDF text with color-key transparency!)
        mid = self.canvas.create_rectangle(
            x - 28, y - 11, x + 28, y + 11,
            outline=col, width=3, tags="mark",
        )
        self.mark_ids.append(mid)
        if len(self.mark_ids) > 120:
            self.canvas.delete(self.mark_ids.pop(0))

    def _check_hotkeys(self) -> None:
        if not IS_WIN:
            return
        if not (key_down(VK_CONTROL) and key_down(VK_MENU)):
            self.hotkey_lock.clear()
            return
        for name, vk, action in (
            ("p", VK_P, self.toggle_pause),
            ("m", VK_M, self.toggle_mark),
            ("c", VK_C, self.clear_marks),
            ("q", VK_Q, self.quit),
        ):
            pressed = key_down(vk)
            if pressed and not self.hotkey_lock.get(name):
                self.hotkey_lock[name] = True
                action()
            elif not pressed:
                self.hotkey_lock[name] = False

    def tick(self) -> None:
        now = time.perf_counter()
        dt = min(0.05, now - self.last_ts)
        self.last_ts = now

        self._check_hotkeys()

        if not self.paused:
            if self.auto_mode:
                self.auto_phase += dt * (0.42 + self.speed * 0.72)
                tx = self.sw * 0.5 + math.sin(self.auto_phase) * (self.sw * 0.34)
                ty = self.sh * 0.48 + math.sin(self.auto_phase * 2) * (self.sh * 0.25)
                target: tuple[float, float] | None = (tx, ty)
            else:
                target = get_cursor_pos()
            self.spider.update(dt, target, self.speed)
            if self.mark_mode and self.spider.speed > 18:
                self._drop_mark(self.spider.x, self.spider.y)

        # Redraw spider layer only (preserves drawn mark rectangles cleanly!)
        self.canvas.delete("spider")
        self.spider.draw(self.canvas, tag="spider")

        # Keep overlay & dock on top periodically without stealing focus
        self.root.after(16, self.tick)

    def quit(self) -> None:
        try:
            self.dock.destroy()
        except Exception:
            pass
        self.root.destroy()

    def run(self) -> None:
        self.root.mainloop()


if __name__ == "__main__":
    DesktopRoamerApp().run()
