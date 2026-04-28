const state = {
  dataset: null,
  filteredPoems: [],
  activePoemId: null,
  searchQuery: "",
  sortMode: "date-asc",
};

const elements = {
  toc: document.getElementById("toc"),
  poemTitle: document.getElementById("poemTitle"),
  poemMeta: document.getElementById("poemMeta"),
  poemBody: document.getElementById("poemBody"),
  prevPoem: document.getElementById("prevPoem"),
  nextPoem: document.getElementById("nextPoem"),
  searchInput: document.getElementById("searchInput"),
  fileLoader: document.getElementById("fileLoader"),
  datasetFileInput: document.getElementById("datasetFileInput"),
  sidebar: document.getElementById("sidebar"),
  sidebarToggle: document.getElementById("sidebarToggle"),
  sidebarLaunch: document.getElementById("sidebarLaunch"),
};

function normalize(value) {
  return (value || "").toLowerCase();
}

function getSearchHaystack(poem) {
  return [
    poem.id,
    poem.title,
    poem.date,
    poem.category,
    poem.sourceName,
    poem.preview,
    poem.body,
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
}

function compareDate(a, b) {
  const dateA = a.date || "";
  const dateB = b.date || "";
  return dateA.localeCompare(dateB);
}

function sortPoems(poems) {
  const sorted = [...poems];

  sorted.sort((a, b) => {
    if (state.sortMode === "date-desc") {
      return compareDate(b, a) || a.id.localeCompare(b.id);
    }
    if (state.sortMode === "title-asc") {
      return a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
    }
    if (state.sortMode === "word-desc") {
      return b.wordCount - a.wordCount || a.title.localeCompare(b.title);
    }
    if (state.sortMode === "word-asc") {
      return a.wordCount - b.wordCount || a.title.localeCompare(b.title);
    }
    return compareDate(a, b) || a.id.localeCompare(b.id);
  });

  return sorted;
}

function getSortLabel() {
  if (state.sortMode === "date-desc") {
    return "Newest first";
  }
  if (state.sortMode === "title-asc") {
    return "Title A-Z";
  }
  if (state.sortMode === "word-desc") {
    return "Longest first";
  }
  if (state.sortMode === "word-asc") {
    return "Shortest first";
  }
  return "Oldest first";
}

function cycleSortMode() {
  const modes = ["date-asc", "date-desc", "title-asc", "word-desc", "word-asc"];
  const currentIndex = modes.indexOf(state.sortMode);
  state.sortMode = modes[(currentIndex + 1) % modes.length];
}

function filterPoems() {
  const poems = state.dataset?.poems || [];
  const query = normalize(state.searchQuery.trim());
  const searchedPoems = !query
    ? poems
    : poems.filter((poem) => getSearchHaystack(poem).includes(query));

  state.filteredPoems = sortPoems(searchedPoems);

  if (!state.filteredPoems.some((poem) => poem.id === state.activePoemId)) {
    state.activePoemId = state.filteredPoems[0]?.id ?? null;
  }
}

function renderToc() {
  if (!state.filteredPoems.length) {
    elements.toc.innerHTML = "<p class=\"toc-empty\">No poems matched your search.</p>";
    return;
  }

  elements.toc.innerHTML = state.filteredPoems
    .map((poem) => {
      const isActive = poem.id === state.activePoemId;
      const dateLabel = poem.date || "Undated";
      return `
        <button class="toc-item ${isActive ? "is-active" : ""}" type="button" data-poem-id="${poem.id}">
          <span class="toc-item__content">
            <span class="toc-item__header">${escapeHtml(poem.title)}</span>
            <span class="toc-item__meta">${escapeHtml(dateLabel)} | ${poem.wordCount} words</span>
          </span>
        </button>
      `;
    })
    .join("");
}

function renderReader() {
  const poem = state.filteredPoems.find((item) => item.id === state.activePoemId);

  if (!poem) {
    elements.poemTitle.textContent = "No poem selected";
    elements.poemMeta.innerHTML = "";
    elements.poemBody.textContent = "";
    elements.prevPoem.disabled = true;
    elements.nextPoem.disabled = true;
    return;
  }

  const poemIndex = state.filteredPoems.findIndex((item) => item.id === poem.id);
  elements.poemTitle.textContent = poem.title;
  elements.poemMeta.innerHTML = [
    poem.id,
    poem.date || "Undated",
    `${poem.wordCount} words`,
    poem.sourceName,
  ]
    .map((value) => `<span>${escapeHtml(value)}</span>`)
    .join("");
  elements.poemBody.textContent = poem.body;
  elements.prevPoem.disabled = poemIndex <= 0;
  elements.nextPoem.disabled = poemIndex === -1 || poemIndex >= state.filteredPoems.length - 1;
  window.location.hash = poem.id;
}

function syncToolbar() {
  return;
}

function render(options = {}) {
  const { preserveTocScroll = false } = options;
  const tocScrollTop = preserveTocScroll ? elements.toc.scrollTop : 0;

  filterPoems();
  renderToc();
  if (preserveTocScroll) {
    elements.toc.scrollTop = tocScrollTop;
  }
  renderReader();
  syncToolbar();
}

function setActivePoem(poemId, options = {}) {
  state.activePoemId = poemId;
  render(options);
}

function stepPoem(direction) {
  const currentIndex = state.filteredPoems.findIndex((poem) => poem.id === state.activePoemId);
  const nextPoem = state.filteredPoems[currentIndex + direction];
  if (nextPoem) {
    setActivePoem(nextPoem.id);
  }
}

function openRandomPoem() {
  if (!state.filteredPoems.length) {
    return;
  }

  const randomIndex = Math.floor(Math.random() * state.filteredPoems.length);
  setActivePoem(state.filteredPoems[randomIndex].id);
}

function applyDataset(dataset) {
  state.dataset = dataset;
  state.filteredPoems = dataset.poems || [];
  state.activePoemId = window.location.hash.replace("#", "") || dataset.poems?.[0]?.id || null;
  elements.fileLoader.hidden = true;
  render();
}

async function loadDefaultDataset() {
  try {
    const response = await fetch("./poems_dataset.json");
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const dataset = await response.json();
    applyDataset(dataset);
  } catch (error) {
    elements.fileLoader.hidden = false;
  }
}

function bindEvents() {
  elements.toc.addEventListener("click", (event) => {
    const button = event.target.closest("[data-poem-id]");
    if (!button) {
      return;
    }

    setActivePoem(button.dataset.poemId, { preserveTocScroll: true });
    elements.sidebar.classList.remove("is-open");
  });

  elements.prevPoem.addEventListener("click", () => stepPoem(-1));
  elements.nextPoem.addEventListener("click", () => stepPoem(1));

  elements.searchInput.addEventListener("input", (event) => {
    state.searchQuery = event.target.value;
    render();
  });

  elements.datasetFileInput.addEventListener("change", async (event) => {
    const [file] = event.target.files;
    if (!file) {
      return;
    }

    const text = await file.text();
    applyDataset(JSON.parse(text));
  });

  elements.sidebarToggle.addEventListener("click", () => {
    elements.sidebar.classList.toggle("is-open");
  });

  elements.sidebarLaunch.addEventListener("click", () => {
    elements.sidebar.classList.add("is-open");
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key.toLowerCase() === "j") {
      stepPoem(1);
    }
    if (event.key === "ArrowUp" || event.key.toLowerCase() === "k") {
      stepPoem(-1);
    }
  });

  window.addEventListener("hashchange", () => {
    const poemId = window.location.hash.replace("#", "");
    if (state.filteredPoems.some((poem) => poem.id === poemId)) {
      setActivePoem(poemId);
    }
  });
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

bindEvents();
syncToolbar();
loadDefaultDataset();
