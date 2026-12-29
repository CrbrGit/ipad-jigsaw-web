import { button, choices, el, sheet } from "./ui.js";
import { t } from "./texts.js";

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/** The visible part in picture pixels, always inside the picture. `zoom` 1 is as large as the picture allows. */
export function cropRect({ zoom, x, y }, width, height, aspect) {
  const wide = width / height > aspect;
  const w = (wide ? height * aspect : width) / zoom, h = (wide ? height : width / aspect) / zoom;
  return { x: clamp(x * width - w / 2, 0, width - w), y: clamp(y * height - h / 2, 0, height - h), width: w, height: h };
}

/** Lets the player choose a part of `image`. Gives that part, or undefined when cancelled. */
export function chooseCrop(image) {
  const { naturalWidth: width, naturalHeight: height } = image;
  // Very long pictures are limited to 2:1 so pieces stay near square.
  const shapes = { original: clamp(width / height, 0.5, 2), landscape: 4 / 3, portrait: 3 / 4, square: 1 };
  let aspect = shapes.original, crop = { zoom: 1, x: 0.5, y: 0.5 };
  const canvas = el("canvas", { role: "img", "aria-label": t("Picture to crop") }), pointers = new Map();
  const slider = el("input", { type: "range", min: "1", max: "5", step: "0.01", value: "1", "aria-label": t("Zoom"), oninput: () => zoomTo(Number(slider.value)) });

  const draw = () => {
    const space = { width: Math.min(innerWidth - 96, 620), height: Math.min(innerHeight - 330, 460) };
    const w = Math.min(space.width, space.height * aspect), h = w / aspect, ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const part = cropRect(crop, width, height, aspect);
    canvas.getContext("2d").drawImage(image, part.x, part.y, part.width, part.height, 0, 0, canvas.width, canvas.height);
  };
  /** Brings the centre back to what is really shown, so moves at the border have no slack. */
  const settle = () => {
    const part = cropRect(crop, width, height, aspect);
    crop.x = (part.x + part.width / 2) / width;
    crop.y = (part.y + part.height / 2) / height;
    draw();
  };
  const zoomTo = (zoom) => { crop.zoom = clamp(zoom, 1, 5); slider.value = String(crop.zoom); settle(); };

  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture?.(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, (e) => pointers.delete(e.pointerId));
  canvas.addEventListener("pointermove", (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const now = { x: e.clientX, y: e.clientY }, other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
    const part = cropRect(crop, width, height, aspect), scale = part.width / canvas.clientWidth / (other ? 2 : 1);
    crop.x -= (now.x - last.x) * scale / width;
    crop.y -= (now.y - last.y) * scale / height;
    pointers.set(e.pointerId, now);
    if (other) {
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      if (before > 10) return zoomTo(crop.zoom * Math.hypot(now.x - other.x, now.y - other.y) / before);
    }
    settle();
  });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoomTo(crop.zoom * Math.exp(-e.deltaY * 0.002)); }, { passive: false });
  const resized = () => draw();
  addEventListener("resize", resized);
  draw();
  return sheet(t("Crop"), (close) => [
    el("div", { class: "crop" }, canvas),
    choices(t("Shape"), [["original", t("Original")], ["landscape", t("Landscape")], ["portrait", t("Portrait")], ["square", t("Square")]], "original", (shape) => {
      aspect = shapes[shape];
      crop = { zoom: 1, x: 0.5, y: 0.5 };
      zoomTo(1);
    }),
    slider,
    el("p", { class: "note" }, t("Drag to move, pinch to zoom.")),
    el("footer", { class: "row" }, button(t("Cancel"), () => close()), button(t("Use Picture"), () => close(cropRect(crop, width, height, aspect)), { class: "main", id: "use-picture" })),
  ], { closable: false }).finally(() => removeEventListener("resize", resized));
}
