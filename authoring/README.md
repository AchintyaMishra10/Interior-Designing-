# Room authoring

Run the commands below from the repository root. The web app can run with the assets already in `dist/`. The tools here are for editing rooms and producing new media.

| Directory | Contents |
| --- | --- |
| [geometry](geometry/) | Five exported room scenes. Each JSON describes furniture, materials, camera poses and mesh buffers. Its matching BIN stores vertex, normal, UV and index arrays. Textures are referenced by repository-relative paths. |
| [models](models/) | Original GLB furniture models and their upstream credits. The optimized files used by the site are in [layout-assets](../dist/layout-assets/). |
| [photos](photos/) | Walnut House before-and-after source images, Walnut surface masks and the three source photographs used to trace collection surfaces. |
| [anchors](anchors/) | Five viewpoints per room, with raw and denoised frames used to produce the guided tours. |
| [sprites](sprites/) | Transparent furniture cutouts used for the plan view. |

[Ungraded media](ungraded/) contains the camera and floor-plan stills and guided videos before finishing. To regrade the originals, copy the stills to `dist/layout-assets/renders/` before running the still finishing script, or copy the videos to `authoring/raw-movies/` before running the movie grading script.

## Export a room design

Edit the [layout definitions](../dist/layouts.js) or [room geometry](../dist/collection-interior.js). After running `npm ci`, use `node authoring/export-room.mjs` to export all five current rooms to `.test-output/geometry/`. The export includes meshes, materials and a 121-point camera path for each room. The checked-in scenes preserve the geometry used for the shipped films. To bake a new design in their place, pass `authoring/geometry` as the export directory.

## Produce images and films

The following tools write into the app's media directories. Run them on a working branch when replacing assets.

- With Blender 4.x, run `blender -b -P authoring/bake.py` for room stills and furniture PNGs, and `blender -b -P authoring/floor-bake.py` for top-down views. The site uses WebP furniture sprites in [renders](../dist/layout-assets/renders/).
- To change a tour, run `blender -b -P authoring/anchor.py` to render its camera anchors. Remove any corresponding old `.clean.jpg` frames before rendering the new film.
- Run `python authoring/movies.py` to project the anchors onto room geometry and encode walkthroughs. This needs NumPy, Pillow, ModernGL, an EGL graphics context and FFmpeg on PATH. Install Intel Open Image Denoise's `oidnDenoise` command to process new anchors. The repository includes denoised anchors for the shipped scenes.
- Use `python authoring/finish-assets.py` for denoising and grading fresh room and floor stills. Use `python authoring/grade-movies.py` to grade the new films. The latter stores its inputs in `authoring/raw-movies/`; start with a fresh backup directory for each new batch.

## Prepare furniture and photo masks

- `python authoring/assets.py` prepares the original GLBs and downloads material scans and lighting from their upstream sources. It needs Pillow, curl and network access. Then run `node authoring/optimize-models.mjs` on the newly prepared files with ImageMagick's `convert` on PATH. The leaf-texture optimization is in `authoring/optimize-leaves.py`; Blender's HDR reduction is in `authoring/downsample-hdr.py`.
- `python authoring/masks.py` rebuilds the three photographed room masks with OpenCV, NumPy, SciPy and Pillow. It writes a collection module and visual previews under `authoring/photos/` for inspection.

See the [asset credits](../dist/layout-assets/CREDITS.txt) for the model, texture and footage sources. The Olive Salon reference film is credited separately from the five guided model walkthroughs.
