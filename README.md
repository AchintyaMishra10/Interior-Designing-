# Zenish Room Studio

![Sunlit Gallery room render from the Zenish Room Studio planner](dist/layout-assets/renders/sunlit-gallery.jpg)

Zenish Room Studio is an interactive interior design website. Start with a furnished room, try a different layout, then walk through it and estimate what the design could cost.

[Open the hosted studio (owner access)](https://forma-room-studio.glacialmule1.chatgpt.site/)

## Try a design

1. Compare the Walnut House transformation with the before-and-after slider, or take the style quiz to find a starting room.
2. Open a room in the planner. Move furniture in the floor plan, then switch to 3D to check the spacing from eye level. Experiment with wall finishes and lighting.
3. Play the room film or explore the edited layout using the walkthrough controls. Open the budget estimator to see how design choices affect the estimate.

## Run locally

With Python 3 installed, run this command from the repository root.

```sh
python -m http.server 8000 --directory dist
```

Open <http://localhost:8000/>. On Windows, you can use `py` in place of `python`. The site runs directly from the bundled HTML, CSS, JavaScript and media. Use a browser with WebGL enabled for interactive 3D.

## Implementation

The floor plan and 3D room share layout data, so moving a piece updates both views. Three.js loads when a design needs live rendering. Camera updates are batched into display frames, and moving furniture reuses its existing geometry.

The web entry points are [the studio](dist/index.html) and [the planner](dist/layout.html). Furniture models, textures, and lighting sources are documented in the [asset credits](dist/layout-assets/CREDITS.txt).

## Browse the source

The browser loads the application modules directly from `dist/`. You can edit these files and refresh the local site to try a change.

| Feature | Source |
| --- | --- |
| Room collection, photo editing and saved designs | [Studio](dist/studio.js) · [Photo engine](dist/photo-engine.js) |
| Before-and-after slider and style quiz | [Discovery controls](dist/style-finder.js) |
| 3D editor and furniture controls | [Planner](dist/app.js) · [Renderer](dist/scene.js) · [Room geometry](dist/collection-interior.js) |
| Layouts, floor plans and first-person movement | [Room definitions](dist/layouts.js) · [Floor plans](dist/floor-plan.js) · [Walkthroughs](dist/walk.js) |
| Budget estimator | [Quantities, pricing and UI](dist/budget.js) |
| Original models, scene data and rendering scripts | [Authoring guide](authoring/README.md) |

## Run the development checks

With Node.js 22.12 or newer installed, run these commands from the repository root.

```sh
npm ci
npm test
npm run benchmark
```

The suite exercises the studio, style quiz, budget, room editing, photo masks and scene updates. The benchmark counts rendering work with an instrumented Three.js renderer. Browser frame rate depends on the device.
