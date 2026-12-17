# Excalidraw for Herdr

> **This is a fork of [coyaSONG/herdr-excalidraw](https://github.com/coyaSONG/herdr-excalidraw).**
> All credit for the editor goes to its author. This fork adds:
>
> - Windows support: drive-letter paths, reloading on outside edits, Ctrl shortcuts, and shapes
>   drawn at the right size when Herdr's zoom is not 100%.
> - Resize and rotate handles on the selection.
> - Opening beside a pane at side-panel width.
> - Editing together with an agent: changes merge per element, a CLI for agents, and a Claude Code skill.

![Excalidraw in a Herdr pane](preview.png)

Sketch diagrams right next to your terminals and agents. This [Herdr](https://herdr.dev) mod
opens `.excalidraw` files in a pane, draws them exactly like Excalidraw (same hand-drawn shapes,
from Excalidraw's own code), lets you draw and edit, and saves back to the file — so agents,
git and the Excalidraw web app all see the same drawing.

[한국어 요약](#한국어-요약)

## Install

Pick one:

- **Ask your agent** (in Herdr):
  `Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/YihongGao/herdr-excalidraw`
- **Copy it yourself**: copy `mods/excalidraw` into `~/.config/herdr-app/mods/`, and merge
  [`keys.json`](keys.json) into `~/.config/herdr-app/keys.json` (it binds <kbd>⌘⇧E</kbd>,
  and <kbd>⌘=</kbd> <kbd>⌘-</kbd> <kbd>⌘0</kbd> to the canvas zoom while a drawing has the keyboard).
- **Build from source**: `npm install && node build.mjs --install` (then merge `keys.json` as above).

Then restart Herdr once so it loads the Excalifont handwriting font that comes with the mod.

## Open a drawing

**Press <kbd>⌘⇧E</kbd>** in any terminal. On Windows and Linux, where
<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> already splits the pane, open the command palette and
run **Excalidraw: open a drawing**.

<img src="docs/launcher.png" alt="The launcher: drawings in the terminal's folder" width="560">

It drops down from the top like Herdr's own picker and follows your theme.

- The list shows the `.excalidraw` files in **that terminal's folder**.
- **Click** one (or <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd>) to open it **beside** the
  pane you were in. **new tab** on a row opens it in a new tab instead.
- **+ New drawing** creates `drawing.excalidraw` (then `drawing-2`, …) and opens it.
- **Choose folder** lists another folder. <kbd>Esc</kbd> closes.

Inside the editor, **Open…** in the bottom bar switches that pane to another drawing. A pane
opened without a file shows the same list in place, and remembers what you pick.

From a shell in Herdr:

```sh
bin/herdr-excalidraw drawing.excalidraw          # beside this terminal (--down, --tab)
```

An agent uses `cli.mjs open`, which leaves your focus alone: see [Agents](#agents).

## Draw

| Tool | Key | |
|---|---|---|
| ↖ Select | <kbd>V</kbd> <kbd>1</kbd> | click a shape (inside or on its outline), shift-click, drag a box from empty canvas; drag to move; drag a handle to resize (<kbd>Shift</kbd> keeps the proportions, <kbd>Alt</kbd> resizes from the center) or the round one to rotate (<kbd>Shift</kbd> snaps to 15°); double-click a shape to label it |
| ✋ Hand | <kbd>H</kbd>, or hold <kbd>Space</kbd> | drag to pan |
| ▭ ◇ ◯ Shapes | <kbd>R</kbd> <kbd>D</kbd> <kbd>O</kbd> | drag; <kbd>Shift</kbd> for square / circle |
| → ╱ Arrow, line | <kbd>A</kbd> <kbd>L</kbd> | drag; an arrow dropped on shapes sticks to them |
| ✎ Draw | <kbd>P</kbd> | freehand |
| T Text | <kbd>T</kbd> | click and type, or double-click anywhere; <kbd>Esc</kbd> to finish |
| ⌫ Eraser | <kbd>E</kbd> | click or drag over things |

Hover a tool for its name and shortcut. The panel on the left sets colors, fill, stroke and font
size — for the selection, or for what you draw next; **Hide** folds it into a small **Style ▸**
chip (remembered per pane).

**Keys:** <kbd>⌫</kbd> delete · <kbd>⌘Z</kbd> undo · <kbd>⌘⇧Z</kbd> redo · <kbd>⌘A</kbd>
select all · arrows nudge · <kbd>Enter</kbd> edit text · <kbd>Esc</kbd> deselect.
**View:** scroll to pan · pinch, or <kbd>⌘</kbd>/<kbd>Ctrl</kbd>+scroll, to zoom at the pointer ·
<kbd>⌘=</kbd> <kbd>⌘-</kbd> zoom · <kbd>⌘0</kbd> or <kbd>⇧0</kbd> back to 100% · <kbd>⇧1</kbd> fit
everything · − / + in the bottom bar.
(<kbd>⌘=</kbd> <kbd>⌘-</kbd> <kbd>⌘0</kbd> need the `mod:excalidraw` section of [`keys.json`](keys.json);
without it, and outside a drawing, they are Herdr's own zoom.)

## Saving and sync

- Every change is saved to the file about half a second later. The bottom bar shows
  *Saved / Unsaved / Saving…*.
- If the file changes on disk — an agent edits it, `git checkout`, the Excalidraw web app —
  the pane reloads it. If you had unsaved changes, they are merged element by element with the
  file and saved. A notification appears only when you and the file changed the same element;
  the newer version wins and <kbd>⌘Z</kbd> brings back the other.
- Files keep everything they had, including elements this editor can't edit yet.

## Agents

The mod includes a command line tool, so an agent and a person can edit one drawing without the agent
writing Excalidraw JSON by hand.

```sh
node ~/.config/herdr-app/mods/excalidraw/cli.mjs summary drawing.excalidraw
node ~/.config/herdr-app/mods/excalidraw/cli.mjs apply drawing.excalidraw ops.json   # or - for stdin
node ~/.config/herdr-app/mods/excalidraw/cli.mjs open drawing.excalidraw             # --down, --tab, --name, --focus
```

- `summary` lists each element on one line: id, type, position, size, label, colors, what each
  arrow connects, and groups.
- `apply` takes a JSON array of `add`, `update`, `delete`, and `connect` operations. It builds complete
  elements (bound labels, bound arrows), writes the file in one step, and prints the new ids. If an
  operation fails, nothing is written.
- `open` shows the drawing beside the terminal it is run in, whatever space or tab you are looking at,
  and gives the focus back if the split took it. `--tab` opens a tab in that terminal's space instead.
  It stops with an error rather than opening somewhere else: Herdr's own `pane.split` and `tab.new`
  default to the pane and space you are looking at, not the agent's.
- The tool needs Node 18 or later and no `node_modules`. `node build.mjs` bundles it into
  `mods/excalidraw/cli.mjs`.
- Text width is estimated, as in the editor, so label boxes are close but not exact.

To teach Claude Code to use it, open the launcher (command palette: **Excalidraw: open a drawing**)
and choose **Set up agents**. It copies the skill that comes with the mod
(`mods/excalidraw/skill/SKILL.md`) to `~/.claude/skills/excalidraw/`. This is the only file the mod
writes outside Herdr's folder and your drawings, and only when you choose it. To do it by hand:

```sh
cp -r ~/.config/herdr-app/mods/excalidraw/skill ~/.claude/skills/excalidraw
```

The skill triggers on `.excalidraw` files, sketches, and wireframes. It tells the agent to show a
drawing with `open`, read with `summary`, edit with `apply`, and look at the result with `herdr-app shot`.

If an agent and you edit the same drawing together, changes merge per element. An agent edit to one
shape does not undo your edit to another. If you both change the same shape, the newer version wins and a
notification tells you.

## Good to know

- Not here yet: editing multi-point lines and elbow arrows, adding
  images, libraries, export. Such elements still show and are kept when saving.
- Clicking inside an unfilled shape selects it (Excalidraw only reacts to the outline), so a
  drag-to-select box has to start on empty canvas, outside any shape.
- Herdr has no text measuring, so boxes around text are close but not exact. Excalifont has
  no Korean glyphs; Korean text uses a system font.
- With a Korean input method on, a shortcut letter can end up at the end of the next text you
  type. Use the toolbar, or switch to English input for shortcuts.
- Speed: about 1000 shapes on screen stay smooth; around 2000 it slows down.

## Development

- `src/main.js` — the pane: launcher and file list, file I/O, tools, pointer and keys, UI.
- `src/picker.js` — the drawing list (launcher and in-pane).
- `src/geometry.js` — elements to native paths, text and image boxes, layers.
- `src/document.js` — reading (with defaults for older files), writing, undo history, element merge.
- `src/open.js` — `open`: finds the caller's pane and splits beside it.
- `src/cli.js` — the agent command line tool (`summary`, `apply`, `open`), bundled to `mods/excalidraw/cli.mjs`.
- `skills/excalidraw/SKILL.md` — the Claude Code skill for agents.
- `test/` — `node --test` (merge rules, CLI round trip, where `open` opens).
- `src/shim.js` — browser globals the Excalidraw packages need, and a `setTimeout` queue.
- `build.mjs` — bundles into `mods/excalidraw/` (committed), patches roughjs for QuickJS,
  copies Excalifont; `--install` copies the mod into Herdr.

Check a build with `herdr-app check mods/excalidraw`. How the mod is built, and what to watch
out for, is in [RECIPE.md](RECIPE.md).

## Licenses

This project: MIT (`LICENSE`). The bundle includes Excalidraw's packages, MIT
(`licenses/excalidraw.txt`, copied into the mod as `LICENSE-excalidraw.txt`), with the code
`@excalidraw/element` bundles itself. Excalifont: SIL Open Font License 1.1 (`fonts/OFL.txt`
in the mod).

## 한국어 요약

Herdr 안에서 터미널 옆에 Excalidraw 그림을 열고 그리는 mod입니다.

1. **설치**: Herdr의 에이전트에게
   `Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/YihongGao/herdr-excalidraw`
   라고 하거나, `mods/excalidraw`를 `~/.config/herdr-app/mods/`에 복사하고 `keys.json`을
   합칩니다. 손글씨 글꼴을 쓰려면 Herdr를 한 번 재시작하세요.
2. **열기**: 터미널에서 <kbd>⌘⇧E</kbd> → 그 터미널 폴더의 `.excalidraw` 목록이 뜹니다.
   클릭하면 옆 pane에, 줄 오른쪽 **new tab**은 새 탭에 열립니다. **+ New drawing**으로 새 그림을 만듭니다.
   편집기 하단의 **Open…**으로 다른 그림으로 바꿀 수 있습니다.
3. **그리기**: 위 툴바나 단축키(V·R·D·O·A·L·P·T·E), 왼쪽 패널로 색과 채우기를 바꿉니다.
4. **저장**: 바꿀 때마다 자동 저장되고, 파일이 밖에서 바뀌면(에이전트, git) 다시 불러옵니다.
5. **참고**: 한글은 시스템 글꼴로 보입니다. 한글 입력기를 켠 채 단축키를 쓰면 다음 텍스트 끝에
   자모가 붙을 수 있으니 툴바를 쓰거나 영문 입력으로 바꿔 주세요.
