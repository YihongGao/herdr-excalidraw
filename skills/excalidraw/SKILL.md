---
name: excalidraw
description: Read and edit .excalidraw drawings, GUI sketches, wireframes, and diagrams that the person sees live in Herdr. Use when the user mentions a .excalidraw file, asks you to sketch a screen, layout, flow, or architecture diagram, or wants to align a UI design with you.
---

# Excalidraw drawings in Herdr

The person has the same `.excalidraw` file open in the Herdr Excalidraw editor, or you open it for them with `open`. You edit the file with a command line tool. The editor shows your change within a second, and the person's edits reach the file about half a second after they make them. Both of you work on one file.

## Rules

- Never write or patch the raw `.excalidraw` JSON by hand. Seeds, version counters, and the pairing of labels with shapes and arrows with shapes are easy to get wrong, and a wrong file shows up broken or loses the person's edits.
- Read the drawing with `summary`. Change it with `apply`.
- Run `summary` again before every round of edits. The person may have moved or added things since your last read.
- Change only what the request needs. Leave elements you did not create alone.

## Find the tool

The tool is `cli.mjs` in the installed mod. Set `CLI` once, then use it in the commands below:

```sh
CLI="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/excalidraw/cli.mjs"
node "$CLI" summary drawing.excalidraw
```

If the file is missing, the mod is not installed. Tell the person to copy `mods/excalidraw` from the herdr-excalidraw repository into `~/.config/herdr-app/mods/`. The tool needs Node 18 or later and nothing else.

## Read a drawing

```sh
node "$CLI" summary drawing.excalidraw
```

The first line gives the element count and the bounds. Each later line is one element:

```
login rectangle x=100 y=100 w=240 h=120 label="Login form" stroke=#1e1e1e fill=#a5d8ff
vsdu1 arrow x=344 y=160 w=152 h=0 label="POST /login" stroke=#1e1e1e fill=transparent end=(496,160) from=login to=api
```

- `x` and `y` are the top-left corner in pixels. `y` grows downward. Arrows and lines start at `x`,`y` and finish at `end`.
- `label` is the text inside a shape or on an arrow. Free text shows `text=` and `fontSize=`.
- `from` and `to` are the ids an arrow connects. A `-` means that end is loose.
- `group=` lists group ids. Elements with the same group id move together in the editor.
- Deleted elements do not appear.

## Open a drawing for the person

```sh
node "$CLI" open drawing.excalidraw
node "$CLI" open --tab --name "Login wireframe" drawing.excalidraw
```

`open` puts the drawing beside your own terminal, as a side panel, and leaves the person's focus where it is. Then tell them where it is.

- Use `open`, not `herdr-app do tab.new` or `pane.split`. Without an explicit target those two act on the space and pane the person is looking at, which may belong to other work, and a tab can't be moved to another space afterwards.
- Run it once per drawing. If the person already has the file open, just edit it.
- Use `--tab` only when the person asks for a tab. It opens in your own space, behind the tab they are looking at.
- If it fails, say so and give the person the full path, to open with "Excalidraw: open a drawing" in the command palette. Don't try another way.

## Edit a drawing

```sh
node "$CLI" apply drawing.excalidraw ops.json
echo '[{"op":"add","type":"rectangle","x":0,"y":0,"label":"Hi"}]' | node "$CLI" apply drawing.excalidraw -
```

`apply` creates the file if it does not exist. It reads a JSON array of operations, runs them in order, and writes the file in one step. If any operation fails, the file stays unchanged and the error names the failing operation. On success it prints the ids it created:

```json
{"ok":true,"results":[{"op":"add","id":"login","labelId":"AbLG..."}]}
```

### Operations

| Operation | Fields |
|---|---|
| add a shape | `type` (`rectangle`, `diamond`, `ellipse`), `x`, `y`, `width`, `height`, `label`, `id` |
| add text | `type: "text"`, `x`, `y`, `text`, `fontSize` |
| add an arrow or line | `type` (`arrow`, `line`), `x`, `y`, and `x2`, `y2` for the end point, or `points` as `[[0,0],[dx,dy]]` relative to `x`,`y` |
| update | `id` and any field to change: `x`, `y`, `width`, `height`, `label`, `text`, `fontSize`, `points`, colors |
| delete | `id`. Its label goes with it, and arrows bound to it come loose. |
| connect | `from` and `to` (ids), `label`. Makes an arrow bound to both shapes. |

Style fields on every operation that creates or updates: `strokeColor`, `backgroundColor`, `fillStyle` (`solid`, `hachure`, `cross-hatch`), `strokeWidth`, `strokeStyle` (`solid`, `dashed`, `dotted`), `roughness` (0 is crisp, 1 is hand-drawn), `opacity` (0 to 100), `roundness` (`"round"` or `"sharp"`), `angle` (radians), `group`. Use `labelColor`, `fontSize`, and `fontFamily` for the label.

Set your own `id` on shapes you will refer to later, such as `"login"`, so `connect` and `update` can name them in the same batch. Ids must be unique. A shape without `width` and `height` gets a default size. An empty `label` on `update` removes the label.

### Example: a login screen

```json
[
  {"op":"add","type":"rectangle","id":"frame","x":0,"y":0,"width":360,"height":520,"roundness":"round"},
  {"op":"add","type":"text","x":24,"y":24,"text":"Sign in","fontSize":28},
  {"op":"add","type":"rectangle","id":"email","x":24,"y":90,"width":312,"height":48,"label":"Email"},
  {"op":"add","type":"rectangle","id":"password","x":24,"y":156,"width":312,"height":48,"label":"Password"},
  {"op":"add","type":"rectangle","id":"submit","x":24,"y":232,"width":312,"height":52,"label":"Sign in","backgroundColor":"#a5d8ff","fillStyle":"solid"}
]
```

## Lay out a drawing

- Units are pixels. A phone screen is about 360 by 760. A desktop window is about 1280 by 800.
- Start at 0,0 or at the empty area below existing content. Use the `summary` bounds to find free space, and leave 40 px or more between groups.
- Keep a grid. Align left edges, and use steps of 8 or 16 px.
- Text width is an estimate, because the tool cannot measure fonts. Give labeled shapes room. Check the result with a screenshot.
- Put the main structure in first, then details, so the person can correct direction early.

## See the drawing

The person sees changes live in the Herdr pane. You see them as text from `summary`. To look at the drawing as an image, take a screenshot of the Herdr window:

```sh
herdr-app shot drawing-check.png
```

The command prints the PNG path. Open that file with an image viewer tool. It captures the whole window, so the drawing must be visible in a pane. If it is in a tab the person isn't looking at, ask them to go there rather than switching for them. Delete the PNG when you finish.

## When the person edits at the same time

Herdr merges your change with the person's edits element by element. Elements you did not touch keep the person's version. If you both changed the same element, the newer version wins, and the person gets a notification. Keep operations small and targeted to avoid this. Run `summary` after a pause to see what the person changed, and treat their changes as the current design.
