import {createIcon} from "../../ui/components/icon.js";

function expansionMotionOff() {
  return document.querySelector(".canvas[data-motion='off']") !== null
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function animateExpansion(element, open, frames) {
  if (element._anim) {
    element._anim.cancel();
    element._anim = null;
  }
  if (expansionMotionOff()) {
    return null;
  }
  element.style.overflow = "hidden";
  const anim = element.animate(frames, {
    duration: open ? 320 : 220,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  });
  element._anim = anim;
  return anim;
}

export function toggleExpansion(panel, open, done) {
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

  const anim = animateExpansion(panel, open, frames);
  if (!anim) {
    panel.hidden = !open;
    done?.();
    return;
  }

  anim.finished.then(() => {
    if (panel._anim !== anim) {
      return;
    }
    panel._anim = null;
    panel.style.overflow = "";
    if (!open) {
      panel.hidden = true;
    }
    done?.();
  }).catch(() => {
  });
}

export function slideExpansion(element, open, settle) {
  const from = element.offsetHeight;
  settle();
  const to = element.offsetHeight;
  const anim = animateExpansion(element, open, [{height: `${from}px`}, {height: `${to}px`}]);
  if (!anim) {
    return;
  }
  element.style.maxHeight = "none";
  anim.finished.then(() => {
    if (element._anim !== anim) {
      return;
    }
    element._anim = null;
    element.style.overflow = "";
    element.style.maxHeight = "";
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
