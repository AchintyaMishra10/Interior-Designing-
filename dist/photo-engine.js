// The room photograph is the lighting pass. Re-map each marked surface's
// reflectance while retaining the photographed shadows, grain and highlights.
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const defaultState = () => ({ colors: {}, exposure: 0, warmth: 0, compare: null });
const linear = Array.from({ length: 256 }, (_, i) => {
  const x = i / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
});
const encode = (value) =>
  Math.round(255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055));

function colorChannels(hex) {
  if (!/^#[\da-f]{6}$/i.test(hex)) return null;
  return [1, 3, 5].map((offset) => linear[parseInt(hex.slice(offset, offset + 2), 16)]);
}

function channelTables(state, originalColor, finishColor) {
  const source = colorChannels(originalColor);
  const target = colorChannels(finishColor);
  // A small opposing shift in R and B models a warmer/cooler illuminant.
  const warmth = [0.29, 0.025, -0.34];
  return warmth.map((coefficient, channel) => {
    const light = 2 ** (state.exposure + state.warmth * coefficient);
    let reflectance = 1;
    if (source && target) {
      const a = clamp(source[channel], 0.014, 0.94);
      const b = clamp(target[channel], 0.014, 0.94);
      reflectance = (b * (1 - a)) / (a * (1 - b));
    }
    return Uint8ClampedArray.from(linear, (value) => {
      // Monotonic filmic curve, anchored at black, sample midtone and white.
      const diffuse = (value * reflectance) / (1 + (reflectance - 1) * value);
      const lit = (diffuse * light) / (1 + Math.max(0, light - 1) * diffuse * 0.8);
      return encode(Math.min(1, lit));
    });
  });
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function rasterizeSurface(surface, width, height) {
  const path = new Path2D();
  let left = width,
    top = height,
    right = 0,
    bottom = 0;
  for (const polygon of surface.polygons) {
    if (polygon.length < 3) continue;
    for (const [i, [u, v]] of polygon.entries()) {
      const x = u * width,
        y = v * height;
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    path.closePath();
  }
  left = clamp(Math.floor(left), 0, width);
  top = clamp(Math.floor(top), 0, height);
  const w = clamp(Math.ceil(right), left, width) - left;
  const h = clamp(Math.ceil(bottom), top, height) - top;
  if (!w || !h) return null;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.translate(-left, -top);
  ctx.fill(path);
  if (surface.holes?.length) {
    ctx.globalCompositeOperation = 'destination-out';
    for (const polygon of surface.holes) {
      ctx.beginPath();
      polygon.forEach(([u, v], i) => {
        if (i === 0) ctx.moveTo(u * width, v * height);
        else ctx.lineTo(u * width, v * height);
      });
      ctx.closePath();
      ctx.fill();
    }
  }
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
  return { surface, left, top, w, h, alpha };
}

function createPass(image, room, width, height) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  const source = ctx.getImageData(0, 0, width, height);
  const result = ctx.createImageData(width, height);
  const masks = room.surfaces
    .map((surface) => rasterizeSurface(surface, width, height))
    .filter(Boolean);
  return { canvas, ctx, source, result, masks };
}

function paintPass(pass, state) {
  const { source, result, masks, ctx } = pass;
  const pixels = source.data;
  const dest = result.data;
  dest.set(pixels);
  if (state.exposure || state.warmth) {
    const [r, g, b] = channelTables(state);
    for (let i = 0; i < pixels.length; i += 4) {
      dest[i] = r[pixels[i]];
      dest[i + 1] = g[pixels[i + 1]];
      dest[i + 2] = b[pixels[i + 2]];
    }
  }
  for (const { surface, left, top, w, h, alpha } of masks) {
    const color = state.colors[surface.id];
    if (!color || color.toLowerCase() === surface.color.toLowerCase()) continue;
    const [r, g, b] = channelTables(state, surface.color, color);
    for (let y = 0; y < h; y++) {
      let p = 4 * ((top + y) * source.width + left);
      let mask = y * w;
      for (let x = 0; x < w; x++, p += 4, mask++) {
        const a = alpha[mask];
        if (!a) continue;
        const red = r[pixels[p]],
          green = g[pixels[p + 1]],
          blue = b[pixels[p + 2]];
        if (a === 255) {
          dest[p] = red;
          dest[p + 1] = green;
          dest[p + 2] = blue;
        } else {
          const weight = a / 255;
          dest[p] += weight * (red - dest[p]);
          dest[p + 1] += weight * (green - dest[p + 1]);
          dest[p + 2] += weight * (blue - dest[p + 2]);
        }
      }
    }
  }
  ctx.putImageData(result, 0, 0);
}

export function createPhotoEngine(canvas, { onSurface, onLayout, fit = 'cover' } = {}) {
  const ctx = canvas.getContext('2d');
  let state = defaultState(),
    room,
    image,
    pass,
    layout,
    frame = 0;
  let revision = 0,
    dirty = true,
    destroyed = false;
  let startPoint;

  function measure() {
    if (!image) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const scale = (fit === 'contain' ? Math.min : Math.max)(
      bounds.width / image.naturalWidth,
      bounds.height / image.naturalHeight,
    );
    const width = image.naturalWidth * scale,
      height = image.naturalHeight * scale;
    layout = {
      left: (bounds.width - width) / 2,
      top: (bounds.height - height) / 2,
      width,
      height,
      bounds,
    };
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const displayWidth = Math.max(1, Math.round(bounds.width * ratio));
    const displayHeight = Math.max(1, Math.round(bounds.height * ratio));
    if (canvas.width !== displayWidth) canvas.width = displayWidth;
    if (canvas.height !== displayHeight) canvas.height = displayHeight;
    const previewScale = Math.min(
      scale * ratio,
      1,
      Math.sqrt(1800000 / (image.naturalWidth * image.naturalHeight)),
    );
    const pxWidth = Math.max(1, Math.round(image.naturalWidth * previewScale));
    const pxHeight = Math.max(1, Math.round(image.naturalHeight * previewScale));
    if (!pass || pass.canvas.width !== pxWidth || pass.canvas.height !== pxHeight) {
      pass = createPass(image, room, pxWidth, pxHeight);
      dirty = true;
    }
    onLayout?.();
  }

  function draw() {
    frame = 0;
    if (!image || !layout || !pass || destroyed) return;
    if (dirty) {
      paintPass(pass, state);
      dirty = false;
    }
    const { left, top, width, height, bounds } = layout;
    ctx.setTransform(canvas.width / bounds.width, 0, 0, canvas.height / bounds.height, 0, 0);
    ctx.clearRect(0, 0, bounds.width, bounds.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(pass.canvas, left, top, width, height);
    if (state.compare !== null) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, bounds.width * state.compare, bounds.height);
      ctx.clip();
      ctx.drawImage(image, left, top, width, height);
      ctx.restore();
    }
  }

  function redraw() {
    if (!frame && !destroyed) frame = requestAnimationFrame(draw);
  }

  const observer = new ResizeObserver(() => {
    measure();
    redraw();
  });
  observer.observe(canvas);

  function pointerDown(event) {
    startPoint =
      event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  }

  function pointerUp(event) {
    if (!event.isPrimary || !startPoint || !layout || !pass) return;
    const moved = Math.hypot(event.clientX - startPoint.x, event.clientY - startPoint.y);
    startPoint = null;
    if (moved > 6) return;
    const bounds = canvas.getBoundingClientRect();
    const u = (event.clientX - bounds.left - layout.left) / layout.width;
    const v = (event.clientY - bounds.top - layout.top) / layout.height;
    const x = Math.floor(u * pass.canvas.width),
      y = Math.floor(v * pass.canvas.height);
    for (let i = pass.masks.length - 1; i >= 0; i--) {
      const mask = pass.masks[i];
      const col = x - mask.left,
        row = y - mask.top;
      if (
        col >= 0 &&
        col < mask.w &&
        row >= 0 &&
        row < mask.h &&
        mask.alpha[row * mask.w + col] > 100
      ) {
        onSurface?.(mask.surface.id);
        break;
      }
    }
  }
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointerup', pointerUp);

  return {
    async setRoom(nextRoom) {
      const attempt = ++revision;
      const nextImage = new Image();
      nextImage.decoding = 'async';
      state = defaultState();
      nextImage.src = nextRoom.src;
      try {
        await nextImage.decode();
      } catch (error) {
        if (attempt === revision) throw error;
        return false;
      }
      if (attempt !== revision || destroyed) return false;
      room = nextRoom;
      image = nextImage;
      pass = null;
      dirty = true;
      measure();
      redraw();
      return true;
    },
    setState(patch) {
      const next = { ...state, ...patch };
      next.colors = { ...next.colors };
      for (const id of Object.keys(next.colors)) {
        if (!/^#[\da-f]{6}$/i.test(next.colors[id])) delete next.colors[id];
      }
      next.exposure = clamp(Number(next.exposure) || 0, -1, 1);
      next.warmth = clamp(Number(next.warmth) || 0, -1, 1);
      next.compare = next.compare == null ? null : clamp(Number(next.compare) || 0, 0, 1);
      dirty ||=
        next.exposure !== state.exposure ||
        next.warmth !== state.warmth ||
        JSON.stringify(next.colors) !== JSON.stringify(state.colors);
      state = next;
      redraw();
    },
    project([u, v]) {
      if (!layout) return { x: 0, y: 0, visible: false };
      const x = layout.left + u * layout.width;
      const y = layout.top + v * layout.height;
      return {
        x,
        y,
        visible: x >= 0 && x <= layout.bounds.width && y >= 0 && y <= layout.bounds.height,
      };
    },
    reset() {
      state = defaultState();
      dirty = true;
      redraw();
    },
    thumbnail() {
      if (!pass) return null;
      if (dirty) {
        paintPass(pass, state);
        dirty = false;
      }
      const width = 240;
      const thumb = makeCanvas(width, Math.round((width * pass.canvas.height) / pass.canvas.width));
      const context = thumb.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(pass.canvas, 0, 0, thumb.width, thumb.height);
      return thumb.toDataURL('image/jpeg', 0.78);
    },
    async exportPNG() {
      if (!room || !image || destroyed) throw new Error('Select a room before exporting.');
      const full = createPass(image, room, image.naturalWidth, image.naturalHeight);
      paintPass(full, state);
      return new Promise((resolve, reject) => {
        full.canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Could not export the room image.'))),
          'image/png',
        );
      });
    },
    destroy() {
      destroyed = true;
      revision++;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointerup', pointerUp);
      pass = image = room = layout = null;
    },
  };
}
