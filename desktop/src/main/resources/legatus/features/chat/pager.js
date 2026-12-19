import {createIcon} from "../../ui/components/icon.js";

export const DIFF_PAGE_ROWS = 16;

// Shared pager: the chat flow owns the wheel gesture, so long panels paginate
// instead of nesting a second scroller.
export function createPager(pages, render) {
  let page = 0;
  const wrap = document.createElement("div");
  wrap.className = "diff-pager";
  const counter = document.createElement("span");
  counter.className = "diff-page-count";
  const prev = createIcon({name: "chevron-right"});
  prev.classList.add("diff-page-btn", "diff-page-prev");
  const next = createIcon({name: "chevron-right"});
  next.classList.add("diff-page-btn", "diff-page-next");
  const sync = () => {
    counter.textContent = `${page + 1} / ${pages}`;
    prev.dataset.disabled = String(page === 0);
    next.dataset.disabled = String(page === pages - 1);
  };
  const go = (delta) => {
    const target = page + delta;
    if (target < 0 || target > pages - 1) {
      return;
    }
    page = target;
    render(page);
    sync();
  };
  prev.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
  wrap.append(prev, counter, next);
  sync();
  return wrap;
}
