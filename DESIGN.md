# Design

Akuse is a window onto the anime you are about to watch. Its art fills the whole window, sharp, like a scene in front of a camera. The controls are a few pieces of dark glass between the viewer and the scene. When attention moves to something in front (scrolling to the rows, opening a dialog, the list of episodes over a video), the scene goes out of focus behind it, the way a camera pulls focus.

The owner gave the register: neutral black, glass and big artwork, "like the photo, Netflix, Amazon, Crunchyroll", and asked for something original instead of a copy. The focus pull and the drop below are akuse's own.

**Reading this as:** a streaming app for Spanish-speaking anime viewers at night, on a PC first and on Android next, in a neutral black and glass language led by the artwork. Dial: ENERGY 2 / RHYTHM 2 / MOTION 2.

## Colour

Neutral. The artwork brings the colour; the interface has none of its own.

| Token | Value | Use |
|---|---|---|
| `--color-1` | `#0b0b0d` | ground |
| `--color-2` | `#17171a` | raised surfaces, fields |
| `--color-3` | `#242428` | hover, secondary buttons |
| `--color-4` | `#37373d` | lines, selected |
| `--glass` | black 58% + blur | pieces over a picture |
| `--font-1`, `--font-2`, `--font-3` | `#f7f7f8`, `#c3c3c9`, `#9b9ba3` | text |
| `--color-important` | the tint at L 0.72 | what is the viewer's: progress, current, switched on |

- **White is the main action.** One white button per screen, and it plays.
- `--tint` is akuse's coral. The viewer can choose another in Settings; an anime page uses the anime's own colour (AniList sends one per anime). It only reaches `--color-important`, never a ground.
- Dark because it is used at night, next to a video.

## Type

Sofia Sans, made for the street signs of a city: it reads from a couch. Sofia Sans Condensed (700 to 900) for titles, because anime titles are long and have to fit in two lines. Sofia Sans (400 to 700) for the rest. Numbers use tabular figures.

## Shape: the drop

The icon is a circle with one straight corner, bottom right. Everything has that corner.

- **The drop** (`--r-drop`): play, avatar, icon buttons, the current page in the menu. A white drop always plays, on every card of the app: the logo is the play button.
- **The stretched drop** (`--r-pill`): buttons, search, tags.
- **Panels and pictures** (`--r-panel`, `--r-picture`): big soft corners and the straight one. The white drop sits in it.

One rule for every card: the picture chooses or opens, the white drop plays.

## Glass

Only where there is a picture behind it: the menu, the search field, the tray of the home page, the player. Surfaces on the plain ground are solid. It is always dark, so that text over it keeps its contrast over any artwork, with a light edge on top. Without `backdrop-filter`, or when the system asks for less transparency, it is a solid surface.

The owner's reference pins glass and rounded buttons on several elements at once; that overrides the dose limits of antislop (R-10, R-11).

## The signature: focus pull

- The scene is one element behind the whole app. Home, anime and profile pages put their art there; the rest keep the last one out of focus.
- Scrolling defocuses it, a dialog defocuses it, choosing another anime crossfades to it.
- The soft copy is a tiny canvas scaled up, not a live filter: it costs nothing while scrolling.
- An anime without wide art shows its cover sharp on the right, over the soft copy of itself. A scene is never only a blur: that looks like something is being hidden.

## Layout

- Home: the first screen is the scene, the name of the anime, the white button and the tray with what the viewer is watching. The rows of covers start under it.
- The menu is a floating piece of glass on the left that opens to show its names; on a phone it is a bar at the bottom.
- The anime page: cover, title and actions over its art; synopsis, facts and episodes below.
- Progress is one thin line per episode ("strip"), filled in the accent. Over 26 episodes, one continuous line.

## Small screens and touch

- Under 600px it is a phone. The menu goes to the bottom with its names, Settings to a gear beside the search field, dialogs come up from the bottom, and the scene is the cover instead of the wide art: it is tall, like the screen.
- From 600 to 960px, a tablet or the smallest window: the menu stays on the left and the margins shrink. Under 500px high, a phone on its side: the scene and the player get shorter.
- What is inside a page looks at the width of the page: five covers per row under 900px, four under 680, three under 540, where the episodes become a list.
- Without a mouse, what is pressed measures 44px, what appears when passing over it is always there, and the lists to choose from are the ones of the system.
- On Android the player is always on its side and without the system bars. The volume is the one of the phone.

## Motion

- Hover and press: 120 to 180 ms.
- Pages and menus: 200 to 260 ms, `cubic-bezier(0.22, 1, 0.36, 1)`, leaving faster than they enter.
- One authored move: the focus pull.
- Nothing moves when the system or Settings asks for less motion.
- Hover styles only where there is a mouse.

## Copy

Neutral Latin American Spanish, with "tú". Buttons say what happens: "Ver episodio 5", not "Ver ahora". Errors say what failed and what to do.
