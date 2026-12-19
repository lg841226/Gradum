import {createIcon} from "../../ui/components/icon.js";

function expansionMotionOff() {
  return document.querySelector(".canvas[data-motion='off']") !== null
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function toggleExpansion(panel, open) {
  if (panel._anim) {
    panel._anim.cancel();
    panel._anim = null;
  }
  if (expansionMotionOff()) {
    panel.hidden = !open;
    return;
  }
  panel.style.overflow = "hidden";
  panel.hidden = false;
  const height = `${panel.scrollHeight}px`;
  const frames = open
    ? [
      {height: "0px", opacity: 0, filter: "blur(4px)", transform: "translateY(-4px)"},
      {height, opacity: 1, filter: "blur(0px)", transform: "none"},
    ]
    : [
      {height, opacity: 1, filter: "blur(0px)"},
      {height: "0px", opacity: 0, filter: "blur(4px)"},
    ];
  const anim = panel.animate(frames, {
    duration: open ? 320 : 220,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  });
  panel._anim = anim;
  anim.finished.then(() => {
    if (panel._anim !== anim) {
      return;
    }
    panel._anim = null;
    panel.style.overflow = "";
    if (!open) {
      panel.hidden = true;
    }
  }).catch(() => {
  });
}

export function attachExpansion(capsule, panel) {
  const item = document.createElement("div");
  item.className = "tool-capsule-item";
  const toggle = createIcon({name: "chevron-down"});
  toggle.classList.add("tool-capsule-toggle");
  let open = false;
  toggle.addEventListener("click", () => {
    open = !open;
    capsule.toggleAttribute("data-expanded", open);
    toggleExpansion(panel, open);
  });
  capsule.append(toggle);
  item.append(capsule, panel);
  return item;
}
