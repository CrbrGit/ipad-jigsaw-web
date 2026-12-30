import { t } from "./texts.js";

// Simple line icons, 24 by 24.
const ICONS = {
  puzzle: "M9 4a2 2 0 0 1 4 0v2h5v5h-2a2 2 0 0 0 0 4h2v5H4v-5h1a2 2 0 0 0 0-4H4V6h5z",
  photos: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01", trophy: "M7 4h10v6a5 5 0 0 1-10 0zM7 6H4c0 3 1 4 3 4M17 6h3c0 3-1 4-3 4M12 15v3M8 20h8",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1",
  back: "M15 5l-7 7 7 7", close: "M6 6l12 12M18 6L6 18", bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V15h7v-1.100A6 6 0 0 0 12 3z",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4", fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  tray: "M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5", edges: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M11 4h2M11 20h2M4 11v2M20 11v2",
  shuffle: "M4 7h3l9 10h4M4 17h3l3-3.300M13 10l3-3h4M17 4l3 3-3 3M17 14l3 3-3 3", share: "M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1",
  trash: "M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5", again: "M5 12a7 7 0 1 0 2-5M7 3v4h4", check: "M5 13l4 4L19 7", star: "M12 3l2.700 6 6.300.600-4.800 4.300 1.400 6.300L12 17l-5.600 3.200 1.400-6.300L3 9.600 9.300 9z",
  one: "M10 8l2-1.500V17M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  nature: "M5 19C5 9 11 5 20 4c0 9-4 15-13 14M5 21c1-5 4-8 8-10", animals: "M12 12c-3 0-5 3-5 5s2 3 5 2c3 1 5 0 5-2s-2-5-5-5zM6 9v2M10 5v3M14 5v3M18 9v2",
  cities: "M4 20V9h7v11M11 20V4h9v16M3 20h18M14 8h3M14 12h3M14 16h3M7 13h1M7 16h1", art: "M12 3a9 9 0 0 0 0 18c2 0 2-1.500 1.500-2.500-.700-1.500.200-2.500 2-2.500H18c2 0 3-2 3-4 0-5-4-9-9-9zM8 11h.01M11 7h.01M16 8h.01",
  cloud: "M7 18a4 4 0 0 1-.500-8A6 6 0 0 1 18 9.500a4.200 4.200 0 0 1-.500 8.500zM12 11v5M10 14l2 2 2-2", folder: "M3 6h6l2 2h10v11H3z",
  space: "M19 14a8 8 0 1 1-8-10 6 6 0 0 0 8 10zM18 3v4M16 5h4", food: "M7 3v7a2 2 0 0 0 2 2v9M5 3v5M9 3v5M17 3c-3 2-3 7-1 9v9M17 3v18",
};

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

/** Builds an element. Text only ever arrives as text, never as markup. */
export function el(tag, properties = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(properties)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
    else if (key === "class") element.className = value;
    else if (key.startsWith("aria-") || key.startsWith("data-") || key === "role" || key === "for") element.setAttribute(key, value);
    else element[key] = value;
  }
  element.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return element;
}

export const button = (label, onclick, properties = {}) => el("button", { type: "button", onclick, ...properties }, label);
export const iconButton = (name, label, onclick, properties = {}) =>
  el("button", { type: "button", onclick, "aria-label": label, title: label, ...properties, class: `icon ${properties.class ?? ""}` }, icon(name));

/** A row of choices of which one is active. */
export function choices(label, options, value, onchange, className = "segments") {
  const group = el("div", { class: className, role: "radiogroup", "aria-label": label });
  const buttons = options.map(([key, content, properties]) => el("button", {
    type: "button", role: "radio", "aria-checked": String(key === value), "data-value": String(key), ...properties,
    onclick: () => { for (const b of buttons) b.setAttribute("aria-checked", String(b.dataset.value === String(key))); onchange(key); },
  }, content));
  group.append(...buttons);
  return group;
}

export const toggle = (label, detail, checked, onchange, properties = {}) => el("label", { class: "toggle" },
  el("span", {}, label, detail ? el("small", {}, detail) : null),
  el("input", { type: "checkbox", role: "switch", checked, onchange: (e) => onchange(e.target.checked), ...properties }));

/** Opens a window over the page. `fill(close)` returns its content; the promise ends when it is closed. */
export function sheet(title, fill, { className = "", closable = true, actions = () => [] } = {}) {
  return new Promise((resolve) => {
    let result;
    const dialog = el("dialog", { class: `sheet ${className}`, "aria-label": title });
    const close = (value) => { result = value; dialog.close(); };
    dialog.addEventListener("close", () => { dialog.remove(); resolve(result); });
    if (closable) dialog.addEventListener("click", (e) => { 
      const r = dialog.getBoundingClientRect();
      if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close();
    });
    else dialog.addEventListener("cancel", (e) => e.preventDefault());
    dialog.append(el("header", {},
      closable ? iconButton("close", t("Close"), () => close(), { class: "plain" }) : null, el("h2", {}, title), ...actions(close)),
      ...[fill(close)].flat().filter((part) => part !== null));
    document.body.append(dialog);
    dialog.showModal();
  });
}

const box = (title, text, buttons) => new Promise((resolve) => {
  let result = false;
  const dialog = el("dialog", { class: "box", role: "alertdialog", "aria-label": title }, el("h2", {}, title), text ? el("p", {}, text) : null,
    el("div", { class: "row" }, ...buttons.map(([label, value, className]) => button(label, () => { result = value; dialog.close(); }, { class: className, "data-answer": String(value) }))));
  dialog.addEventListener("close", () => { dialog.remove(); resolve(result); });
  document.body.append(dialog);
  dialog.showModal();
});
export const inform = (title, text) => box(title, text, [[t("OK"), true, "main"]]);
export const confirmed = (title, text, action, danger = true) => box(title, text, [[t("Cancel"), false, ""], [action, true, danger ? "danger" : "main"]]);

/** Hands a file to the system's share window, or downloads it where that does not exist. Must follow a tap directly. */
export async function shareFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (error) { if (error.name === "AbortError") return; }
  }
  const link = el("a", { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
