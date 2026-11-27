# Zenish Room Studio

![Sunlit Gallery room render from the Forma planner](dist/layout-assets/renders/sunlit-gallery.jpg)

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
