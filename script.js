// URL for Tag Data
const DATA_URL =
  "https://raw.githubusercontent.com/sixeightyfour/DataMaBobber/refs/heads/main/docs/data/scp_articles_detailed.json";
const form = document.getElementById("searchForm");
const urlInput = document.getElementById("urlInput");
const statusEl = document.getElementById("status");
const sourceArticleEl = document.getElementById("sourceArticle");
const resultsEl = document.getElementById("results");

let articles = [];

// Submit Trigger
form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const enteredUrl = normalizeUrl(urlInput.value);

  clearPage();
  setStatus("Loading...");

  try {
    if (articles.length === 0) {
      articles = await loadArticles();
    }

    const sourceArticle = findArticleByUrl(enteredUrl, articles);

    if (!sourceArticle) {
      setStatus("No matching article found for that URL.");
      return;
    }

    const matches = findSimilarArticles(sourceArticle, articles, 20);

    renderSourceArticle(sourceArticle);
    renderResults(sourceArticle, matches);

    setStatus(`Found ${matches.length} similar pages.`);
  } catch (error) {
    console.error(error);
    setStatus("Something went wrong while loading / processing the data.");
  }
});

// Load JSON from URL
async function loadArticles() {
  const response = await fetch(DATA_URL);

  if (!response.ok) {
    throw new Error(`Failed to fetch JSON: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();

  console.log("Fetched JSON root:", data);

  if (Array.isArray(data)) {
    return data;
  }

  if (Array.isArray(data.articles)) {
    return data.articles;
  }

  if (Array.isArray(data.data)) {
    return data.data;
  }

  if (Array.isArray(data.results)) {
    return data.results;
  }

  const firstArrayValue = Object.values(data).find((value) => Array.isArray(value));

  if (firstArrayValue) {
    return firstArrayValue;
  }

  throw new Error("Could not find an article array in the fetched JSON.");
}

// Get Article Data from URL JSON
function findArticleByUrl(enteredUrl, articleList) {
  return articleList.find((article) => normalizeUrl(article.url) === enteredUrl);
}

// Identify Similar Articles by Jaccard Index (Shared Tags Divided by Different Tags)
function findSimilarArticles(sourceArticle, articleList, limit = 20) {
  const sourceTags = cleanTags(sourceArticle.tags);

  return articleList
    .filter((article) => article.url !== sourceArticle.url)
    .map((article) => {
      const targetTags = cleanTags(article.tags);

      const sharedTags = [...sourceTags].filter((tag) => targetTags.has(tag));
      const unionTags = new Set([...sourceTags, ...targetTags]);

      const jaccardPercent =
        unionTags.size === 0 ? 0 : (sharedTags.length / unionTags.size) * 100;

      const sourceOverlapPercent =
        sourceTags.size === 0 ? 0 : (sharedTags.length / sourceTags.size) * 100;

      return {
        article,
        sharedTags,
        sharedCount: sharedTags.length,
        totalSourceTags: sourceTags.size,
        totalTargetTags: targetTags.size,
        jaccardPercent,
        sourceOverlapPercent
      };
    })
    .filter((result) => result.sharedCount > 0)
    .sort((a, b) => {
      if (b.jaccardPercent !== a.jaccardPercent) {
        return b.jaccardPercent - a.jaccardPercent;
      }

      if (b.sharedCount !== a.sharedCount) {
        return b.sharedCount - a.sharedCount;
      }

      return b.article.current_rating - a.article.current_rating;
    })
    .slice(0, limit);
}

// Remove Hidden / Crom Tags from Comparison
function cleanTags(tags) {
  if (!Array.isArray(tags)) {
    return new Set();
  }

  return new Set(
    tags
      .filter(Boolean)
      .map((tag) => String(tag).trim().toLowerCase())
      .filter((tag) => !tag.startsWith("_"))
      .filter((tag) => !tag.startsWith("crom:"))
  );
}

function normalizeUrl(url) {
  try {
    const parsed = new URL(url.trim());

    parsed.protocol = parsed.protocol.replace("https:", "http:");
    parsed.hash = "";
    parsed.search = "";

    return parsed.toString().replace(/\/$/, "");
  } catch {
    return url.trim().replace(/\/$/, "");
  }
}

// Display Source Article
function renderSourceArticle(article) {
  sourceArticleEl.classList.remove("hidden");

  sourceArticleEl.innerHTML = `
    <h2>Source: SCP-${String(article.scp_number).padStart(3, "0")}</h2>
    <p class="meta">
      Rating: ${formatNumber(article.current_rating)}
      · Created: ${escapeHtml(article.createdDate || "Unknown")}
    </p>
    <p>
      <a href="${escapeAttribute(article.url)}" target="_blank" rel="noopener noreferrer">
        Open source article
      </a>
    </p>
    ${renderTags(article.tags)}
  `;
}

// Display Results
function renderResults(sourceArticle, matches) {
  if (matches.length === 0) {
    resultsEl.innerHTML = "<p>No similar pages found.</p>";
    return;
  }

  resultsEl.innerHTML = matches
    .map((match, index) => {
      const article = match.article;
      const title = `SCP-${String(article.scp_number).padStart(3, "0")}`;

      return `
        <article class="result-card">
          <h3>${index + 1}. ${title}</h3>

          <p class="meta">
            Similarity: ${match.jaccardPercent.toFixed(2)}%
            · Shared tags: ${match.sharedCount}
            · Source tag coverage: ${match.sourceOverlapPercent.toFixed(2)}%
            · Rating: ${formatNumber(article.current_rating)}
          </p>

          <p class="meta">
            Author: ${escapeHtml(getAuthorName(article))}
            · Created: ${escapeHtml(article.createdDate || "Unknown")}
          </p>

          <p>
            <a href="${escapeAttribute(article.url)}" target="_blank" rel="noopener noreferrer">
              Open article
            </a>
          </p>

          <strong>Shared tags:</strong>
          ${renderTags(match.sharedTags, true)}
        </article>
      `;
    })
    .join("");
}

// Lists Tags
function renderTags(tags, matching = false) {
  if (!Array.isArray(tags) || tags.length === 0) {
    return "<p>No tags available.</p>";
  }

  const className = matching ? "tag matching-tag" : "tag";

  return `
    <div class="tags">
      ${tags
        .map((tag) => `<span class="${className}">${escapeHtml(tag)}</span>`)
        .join("")}
    </div>
  `;
}

// Author Name
function getAuthorName(article) {
  if (Array.isArray(article.attributions) && article.attributions.length > 0) {
    return article.attributions.join(", ");
  }

  if (article.poster && article.poster.name) {
    return article.poster.name;
  }

  return "Unknown";
}

// Article Number
function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "Unknown";
  }

  return Number(value).toLocaleString();
}

// Display Status / Error Message
function setStatus(message) {
  statusEl.textContent = message;
}

// Hide Results Page
function clearPage() {
  statusEl.textContent = "";
  resultsEl.innerHTML = "";
  sourceArticleEl.innerHTML = "";
  sourceArticleEl.classList.add("hidden");
}

// HTML Escaping
function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}
