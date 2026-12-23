const API_BASE = "https://api.quran.com/api/v4";

let chapters = [];
let reciters = [];
let audioFiles = new Map();
let isSortedDescending = false;

const reciterSelect = document.getElementById("reciterSelect");
const searchInput = document.getElementById("searchInput");
const sortBtn = document.getElementById("sortBtn");
const randomBtn = document.getElementById("randomBtn");
const highlight = document.getElementById("highlight");
const statusMessage = document.getElementById("statusMessage");
const trackCount = document.getElementById("trackCount");
const tracksContainer = document.getElementById("tracksContainer");

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Erreur HTTP ${response.status}`);
  }
  return response.json();
}

async function loadChapters() {
  try {
    const data = await fetchJson(`${API_BASE}/chapters?language=fr`);
    return data.chapters || [];
  } catch (error) {
    console.error("Impossible de charger les sourates :", error);
    return [];
  }
}

async function loadReciters() {
  try {
    const data = await fetchJson(`${API_BASE}/resources/recitations?language=fr`);
    return data.recitations || [];
  } catch (error) {
    console.error("Impossible de charger les récitants :", error);
    return [];
  }
}

function populateReciters(reciterList) {
  reciterSelect.innerHTML = "";

  if (!reciterList.length) {
    reciterSelect.innerHTML = '<option value="">Aucun récitant disponible</option>';
    reciterSelect.disabled = true;
    return;
  }

  reciterSelect.disabled = false;
  reciterSelect.innerHTML = reciterList.map((reciter) => {
    const name = reciter.reciter_name
      || reciter.name
      || reciter.translated_name?.name
      || `Récitant ${reciter.id}`;
    return `<option value="${reciter.id}">${escapeHtml(name)}</option>`;
  }).join("");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getReciterName(reciter) {
  return reciter?.reciter_name
    || reciter?.name
    || reciter?.translated_name?.name
    || "";
}

function getAudioUrl(audioFile) {
  if (!audioFile) return null;

  const rawUrl = audioFile.audio_url || audioFile.url || audioFile.file_path;
  if (!rawUrl) return null;
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  return `https://cdn.quran.com/${rawUrl.replace(/^\/+/, "")}`;
}

async function loadAudio(reciterId, chapterId) {
  const data = await fetchJson(
    `${API_BASE}/chapter_recitations/${encodeURIComponent(reciterId)}/${encodeURIComponent(chapterId)}`
  );
  return data.audio_file || null;
}

async function loadChapterAudios(reciterId) {
  audioFiles = new Map();
  statusMessage.classList.remove("error");
  statusMessage.textContent = "Chargement des récitations...";

  const selectedReciter = reciters.find((reciter) => String(reciter.id) === String(reciterId));
  const reciterName = getReciterName(selectedReciter);

  const batchSize = 12;
  let loaded = 0;

  for (let start = 0; start < chapters.length; start += batchSize) {
    const batch = chapters.slice(start, start + batchSize);
    const results = await Promise.all(
      batch.map(async (chapter) => {
        try {
          const audioFile = await loadAudio(reciterId, chapter.id);
          return [chapter.id, getAudioUrl(audioFile)];
        } catch (error) {
          console.warn(`Audio indisponible pour la sourate ${chapter.id}`, error);
          return [chapter.id, null];
        }
      })
    );

    results.forEach(([chapterId, url]) => {
      if (url) audioFiles.set(chapterId, url);
    });

    loaded += batch.length;
    statusMessage.textContent = reciterName
      ? `Récitation de ${reciterName} : ${Math.min(loaded, chapters.length)} / ${chapters.length}`
      : `Chargement des récitations : ${Math.min(loaded, chapters.length)} / ${chapters.length}`;

    renderTracks(getVisibleChapters());
  }

  statusMessage.textContent = reciterName
    ? `Récitations chargées avec ${reciterName}`
    : "Récitations chargées";
  renderTracks(getVisibleChapters());
}

function renderTracks(chapterList) {
  if (!chapterList.length) {
    tracksContainer.innerHTML = '<div class="empty-state">Aucune sourate ne correspond à votre recherche.</div>';
    trackCount.textContent = "0 sourate";
    return;
  }

  tracksContainer.innerHTML = chapterList.map((chapter, index) => {
    const audioUrl = audioFiles.get(chapter.id);
    const translatedName = chapter.translated_name?.name || chapter.name_simple;

    return `
      <article class="track-card" style="animation-delay:${Math.min(index * 20, 300)}ms">
        <div class="chapter-number">${chapter.id}</div>
        <div class="chapter-info">
          <h3>${escapeHtml(translatedName)}</h3>
          <p class="chapter-meta">
            <span>${chapter.verses_count} versets</span>
            <span class="dot"></span>
            <span>${escapeHtml(chapter.revelation_place || "")}</span>
          </p>
          ${chapter.name_arabic ? `<span class="chapter-arabic">${escapeHtml(chapter.name_arabic)}</span>` : ""}
        </div>
        ${audioUrl
          ? `<audio controls preload="none" aria-label="Écouter ${escapeHtml(translatedName)}">
              <source src="${escapeHtml(audioUrl)}" type="audio/mpeg">
            </audio>`
          : '<p class="no-audio">Audio non disponible</p>'}
      </article>
    `;
  }).join("");

  trackCount.textContent = `${chapterList.length} sourate${chapterList.length > 1 ? "s" : ""}`;
}

function getVisibleChapters() {
  const keyword = searchInput.value.trim().toLocaleLowerCase("fr");
  let visible = chapters.filter((chapter) => {
    const names = [
      chapter.name_simple,
      chapter.name_complex,
      chapter.name_arabic,
      chapter.translated_name?.name
    ].filter(Boolean);
    return names.some((name) => String(name).toLocaleLowerCase("fr").includes(keyword));
  });

  if (isSortedDescending) {
    visible = [...visible].sort((a, b) => b.verses_count - a.verses_count);
  }

  return visible;
}

function showRandomChapter() {
  if (!chapters.length) return;

  const randomChapter = chapters[Math.floor(Math.random() * chapters.length)];
  highlight.innerHTML = `
    <article class="highlight-card">
      <div class="highlight-number">${randomChapter.id}</div>
      <div>
        <h3>${escapeHtml(randomChapter.translated_name?.name || randomChapter.name_simple)}</h3>
        <p>${randomChapter.verses_count} versets · ${escapeHtml(randomChapter.revelation_place || "")}</p>
      </div>
      ${randomChapter.name_arabic
        ? `<div class="highlight-arabic">${escapeHtml(randomChapter.name_arabic)}</div>`
        : ""}
    </article>
  `;
  highlight.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function init() {
  statusMessage.textContent = "Chargement des sourates et des récitants...";

  try {
    const [chapterList, reciterList] = await Promise.all([
      loadChapters(),
      loadReciters()
    ]);

    chapters = chapterList;
    reciters = reciterList;
    populateReciters(reciters);

    if (!chapters.length) {
      statusMessage.textContent = "Impossible de charger les sourates.";
      statusMessage.classList.add("error");
      trackCount.textContent = "";
      tracksContainer.innerHTML = '<div class="empty-state">Une erreur est survenue pendant le chargement.</div>';
      return;
    }

    renderTracks(chapters);
    statusMessage.textContent = "Les sourates sont prêtes";

    if (reciters.length) {
      await loadChapterAudios(reciterSelect.value);
    }
  } catch (error) {
    console.error("Erreur d'initialisation :", error);
    statusMessage.textContent = "Impossible de charger les données.";
    statusMessage.classList.add("error");
  }
}

searchInput.addEventListener("input", () => {
  renderTracks(getVisibleChapters());
});

sortBtn.addEventListener("click", () => {
  isSortedDescending = !isSortedDescending;
  sortBtn.classList.toggle("active", isSortedDescending);
  sortBtn.setAttribute("aria-pressed", String(isSortedDescending));
  renderTracks(getVisibleChapters());
});

randomBtn.addEventListener("click", showRandomChapter);

reciterSelect.addEventListener("change", async () => {
  if (reciterSelect.value) {
    await loadChapterAudios(reciterSelect.value);
  }
});

document.querySelector(".mobile-menu").addEventListener("click", () => {
  const sidebar = document.querySelector(".sidebar");
  sidebar.style.transform = sidebar.style.transform === "translateX(0%)"
    ? "translateX(-100%)"
    : "translateX(0%)";
});

init();
