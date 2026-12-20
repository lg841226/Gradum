import {createPager} from "./pager.js";

const SEARCH_PAGE_ROWS = 5;

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (urlError) {
    return "";
  }
}

function createFavicon(result) {
  const letter = ((result.title || result.url || "?").trim().charAt(0) || "?").toUpperCase();
  const src = typeof result.faviconUrl === "string" ? result.faviconUrl : "";
  if (!src) {
    return Object.assign(document.createElement("span"), {className: "search-fav", textContent: letter});
  }
  const img = document.createElement("img");
  img.className = "search-fav search-fav-img";
  img.src = src;
  img.loading = "lazy";
  img.addEventListener("error", () => {
    img.replaceWith(Object.assign(document.createElement("span"), {className: "search-fav", textContent: letter}));
  });
  return img;
}

function createSearchRow(result, rank) {
  const row = document.createElement("div");
  row.className = "search-row";
  row.append(Object.assign(document.createElement("span"), {className: "search-rank", textContent: String(rank)}));
  row.append(createFavicon(result));

  const main = document.createElement("div");
  main.className = "search-main";
  const top = document.createElement("div");
  top.className = "search-top";
  const title = document.createElement("a");
  title.className = "search-title";
  title.textContent = result.title || result.url || "(untitled)";
  if (result.url) {
    title.href = result.url;
    title.target = "_blank";
    title.rel = "noopener noreferrer";
  }
  top.append(title);
  const domain = domainOf(result.url || "");
  if (domain) {
    top.append(Object.assign(document.createElement("span"), {className: "search-dom", textContent: domain}));
  }
  main.append(top);
  const snippet = String(result.snippet ?? "").replace(/\s+/g, " ").trim();
  if (snippet) {
    main.append(Object.assign(document.createElement("div"), {className: "search-snip", textContent: snippet}));
  }
  row.append(main);
  return row;
}

export function createSearchPanel(data) {
  /** @type {any} */
  const result = data.result ?? {};
  const panel = document.createElement("div");
  panel.className = "tool-capsule-diff search-panel";
  panel.hidden = true;
  const body = document.createElement("div");
  body.className = "diff-body";
  panel.append(body);

  const results = Array.isArray(result.results) ? result.results : null;
  if (!results || !results.length) {
    const note = Object.assign(document.createElement("div"), {
      className: "search-note",
      textContent: data.success === true
        ? "the search results were compacted from history"
        : String(result.error?.message ?? "the search failed"),
    });
    body.append(note);
    return panel;
  }

  if (results.length <= SEARCH_PAGE_ROWS) {
    results.forEach((item, index) => body.append(createSearchRow(item, index + 1)));
    return panel;
  }
  const render = (page) => {
    body.replaceChildren();
    for (const [offset, item] of results.slice(page * SEARCH_PAGE_ROWS, (page + 1) * SEARCH_PAGE_ROWS).entries()) {
      body.append(createSearchRow(item, page * SEARCH_PAGE_ROWS + offset + 1));
    }
  };
  render(0);
  const footer = document.createElement("div");
  footer.className = "diff-footer";
  footer.append(createPager(Math.ceil(results.length / SEARCH_PAGE_ROWS), render));
  panel.append(footer);
  return panel;
}
