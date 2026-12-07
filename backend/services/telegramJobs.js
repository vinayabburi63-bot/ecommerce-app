const cheerio = require("cheerio");

const CHANNEL_URL = "https://t.me/s/offcampusjobs4u";
const CHANNEL_NAME = "OffCampusJobs4u.com";
const CHANNEL_POST_URL = "https://t.me/offcampusjobs4u";
const SYNC_INTERVAL_MS = 15 * 60 * 1000;
const MAX_FEED_POSTS = 24;
const MAX_JOB_AGE_DAYS = 45;
const FETCH_TIMEOUT_MS = 12000;

const FRESHER_SIGNALS =
  /\b(?:fresher|freshers|entry[\s-]?level|graduate|graduates|new[\s-]?grad|trainee|internship|intern|campus hire|no prior experience|no minimum.{0,30}experience|0[\s-]*(?:to|-)[\s-]*1\s+years?)\b/i;
const SENIOR_TITLES = /\b(?:senior|sr\.?|lead|manager|director|principal|staff|head of)\b/i;
const MINIMUM_EXPERIENCE = /\b(?:minimum(?: of)?|at least|requires?|requiring)\s+(?:[2-9]\d*|[2-9](?:\.\d+)?)\+?\s*(?:years?|yrs?)\b|\b[2-9]\d?\+?\s*(?:years?|yrs?)\s+(?:of\s+)?experience\b/i;
const APPLY_TEXT = /\bapply(?:\s+(?:now|online|here|for|to|at))?\b|\bapplication\b|\bofficial (?:job|careers?)\b/i;
const INDIA_LOCATION_SIGNAL = /\b(?:india|bengaluru|bangalore|hyderabad|chennai|mumbai|pune|gurugram|gurgaon|noida|delhi)\b/i;
const LOCATION_ALIASES = [
  ["Bengaluru, India", /\b(?:bengaluru|bangalore)\b/i],
  ["Hyderabad, India", /\bhyderabad\b/i],
  ["Chennai, India", /\bchennai\b/i],
  ["Mumbai, India", /\bmumbai\b/i],
  ["Pune, India", /\bpune\b/i],
  ["Gurugram, India", /\b(?:gurugram|gurgaon)\b/i],
  ["Noida, India", /\bnoida\b/i],
  ["Delhi, India", /\bnew delhi|delhi\b/i],
  ["Remote, India", /\bremote\b/i],
];

const state = {
  jobs: [],
  lastSyncedAt: null,
  lastAttemptAt: null,
  error: null,
};
const articleCache = new Map();
let activeSync = null;
let refreshTimer = null;

function safeHttpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function textWithLineBreaks(element) {
  const clone = element.clone();
  clone.find("br").replaceWith("\n");
  return clone.text().replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
}

function sourceArticleUrl(url) {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      /(^|\.)offcampusjobs4u\.com$/i.test(parsed.hostname) &&
      parsed.pathname !== "/"
    );
  } catch {
    return false;
  }
}

function isSocialOrSourceLink(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return [
      "telegram.me",
      "t.me",
      "whatsapp.com",
      "facebook.com",
      "instagram.com",
      "x.com",
      "offcampusjobs4u.com",
    ].some(domain => hostname === domain || hostname.endsWith(`.${domain}`));
  } catch {
    return true;
  }
}

function parseTelegramPosts(html, limit = MAX_FEED_POSTS) {
  const $ = cheerio.load(html);
  const posts = [];

  $(".tgme_widget_message[data-post]").each((_, element) => {
    const message = $(element);
    const postPath = message.attr("data-post");
    if (!/^offcampusjobs4u\/\d+$/i.test(postPath || "")) return;
    const postId = postPath && postPath.split("/").pop();
    const textNode = message.find(".tgme_widget_message_text").first();
    const text = textWithLineBreaks(textNode);
    const postedAt = message.find(".tgme_widget_message_date time").attr("datetime");

    if (!postId || !text || !postedAt || Number.isNaN(Date.parse(postedAt))) return;

    const links = textNode.find("a[href]").toArray().map(anchor => ({
      url: safeHttpsUrl($(anchor).attr("href")),
      label: textWithLineBreaks($(anchor)),
    })).filter(link => link.url);

    const articleUrl = links.find(link => sourceArticleUrl(link.url))?.url;
    const directApplyUrl = links.find(link =>
      APPLY_TEXT.test(link.label) &&
      !isSocialOrSourceLink(link.url)
    )?.url;
    const title = text.split(/\n+/).map(line => line.trim()).find(Boolean) || "";

    posts.push({
      id: postId,
      sourceUrl: `https://t.me/${postPath}`,
      title: title.replace(/\s*(?:apply link|apply here)\s*:?.*$/i, "").trim(),
      text,
      articleUrl,
      directApplyUrl,
      postedAt,
    });
  });

  return posts
    .sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt))
    .slice(0, limit);
}

function inferCategory(title, description) {
  const text = `${title} ${description}`.toLowerCase();
  if (/\b(?:data|business|financial|research)\s+analyst\b|\bdata scientist\b|\bdata engineer\b/.test(text)) return "Data";
  if (/\b(?:ux|ui|product|visual|graphic)\s+design(?:er)?\b/.test(text)) return "Design";
  if (/\bmarket(?:ing|er)|social media|content writer\b/.test(text)) return "Marketing";
  if (/\b(?:product manager|product analyst)\b/.test(text)) return "Product";
  if (/\b(?:sales|business development|account executive)\b/.test(text)) return "Sales";
  if (/\b(?:customer success|customer support|customer service|associate ar)\b/.test(text)) return "Customer Success";
  if (/\b(?:operations|operation associate)\b/.test(text)) return "Operations";
  if (/\b(?:hr|human resources|recruiter)\b/.test(text)) return "People";
  if (/\b(?:finance|accountant|accounting)\b/.test(text)) return "Finance";
  if (/\b(?:engineer|engineering|developer|development|sde|qa|quality assurance|devops|software|technical)\b/.test(text)) return "Engineering";
  return "Other";
}

function getTableValue($, content, labelPattern) {
  let value = "";
  content.find("tr").each((_, row) => {
    const cells = $(row).find("th, td");
    if (cells.length > 1 && labelPattern.test(cells.first().text().trim())) {
      value = cells.eq(1).text().trim();
    }
  });
  return value;
}

function inferLocation(title, text) {
  const haystack = `${title} ${text.slice(0, 1800)}`;
  const match = LOCATION_ALIASES.find(([, pattern]) => pattern.test(haystack));
  return match ? match[0] : "India";
}

function inferSalary($, content, articleText, summary) {
  const salaryValues = [];
  content.find("tr").each((_, row) => {
    const cells = $(row).find("th, td");
    if (cells.length > 1 && /\b(?:salary|ctc|compensation|pay)\b/i.test(cells.first().text())) {
      salaryValues.push(cells.eq(1).text().trim());
    }
  });
  salaryValues.push(...articleText.split(/\n/).filter(line => /\b(?:salary|ctc|compensation|pay range)\b/i.test(line)));
  if (/\b(?:salary|ctc|compensation)\b/i.test(summary)) salaryValues.push(summary);

  for (const value of salaryValues) {
    if (/\b(?:not disclosed|not specified|undisclosed)\b/i.test(value)) return "Not disclosed";
    if (/\b(?:competitive|best in industry|negotiable)\b/i.test(value)) return "Competitive";
    const match = value.match(/₹\s?\d[\d,.]*(?:\s*(?:-|–|to)\s*₹?\s?\d[\d,.]*)?\s*(?:LPA|lakhs?(?:\s+per\s+annum)?|per annum)\b/i);
    if (match) return match[0].replace(/\s+/g, " ").trim();
  }
  return "Not disclosed";
}

function getApplicationDeadline($, content, articleText) {
  const candidates = [];
  content.find("tr").each((_, row) => {
    const cells = $(row).find("th, td");
    const label = cells.first().text().trim();
    if (cells.length > 1 && /last date|posting end date|application deadline|closing date|apply before/i.test(label)) {
      candidates.push(cells.eq(1).text().trim());
    }
  });

  const applicationPeriod = articleText.match(/application period[^\n]{0,180}/i);
  const periodDates = applicationPeriod
    ? applicationPeriod[0].match(/\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+\s*,?\s+20\d{2}/g)
    : null;
  if (periodDates?.length) candidates.push(periodDates[periodDates.length - 1]);

  const deadlineLines = articleText.matchAll(/(?:last date(?: to apply)?|application deadline|closing date|apply before)[^\n]{0,120}/gi);
  for (const line of deadlineLines) candidates.push(line[0]);

  for (const candidate of candidates) {
    const dateText = candidate.match(/\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+\s*,?\s+20\d{2}|[A-Za-z]+\s+\d{1,2},?\s+20\d{2}|\d{4}-\d{2}-\d{2}/i)?.[0];
    if (!dateText) continue;
    const date = new Date(dateText);
    if (Number.isNaN(date.getTime())) continue;
    date.setHours(23, 59, 59, 999);
    return date;
  }
  return null;
}

function inferTags(postText, title, category) {
  const hashtags = [...postText.matchAll(/#([\w-]+)/g)].map(match => match[1].replace(/-/g, " "));
  const terms = title.match(/\b(?:Java|Python|React|SQL|Selenium|Testing|Marketing|Analyst|Engineer|Developer|Design)\b/gi) || [];
  return [...new Set([...terms, ...hashtags, category, "Fresher friendly"])].slice(0, 3);
}

function parseJobArticle(post, html) {
  const $ = cheerio.load(html || "");
  const article = $(".entry-content, .td-post-content, article").first();
  const content = article.length ? article : $("body");
  const articleText = textWithLineBreaks(content);
  const title = $("h1").first().text().trim() || post.title;
  const summary = $('meta[property="og:description"]').attr("content") ||
    $('meta[name="description"]').attr("content") || "";
  const completeText = `${post.text}\n${title}\n${summary}\n${articleText}`;

  if (!FRESHER_SIGNALS.test(completeText)) return null;
  if (SENIOR_TITLES.test(title) || MINIMUM_EXPERIENCE.test(completeText)) return null;
  if (!INDIA_LOCATION_SIGNAL.test(completeText)) return null;
  const deadline = getApplicationDeadline($, content, articleText);
  if (deadline && deadline < new Date()) return null;

  const applyLink = content.find("a[href]").toArray().map(anchor => ({
    url: safeHttpsUrl($(anchor).attr("href")),
    label: textWithLineBreaks($(anchor)),
  })).find(link =>
    link.url &&
    APPLY_TEXT.test(link.label) &&
    !isSocialOrSourceLink(link.url)
  );
  const applyUrl = applyLink?.url || post.directApplyUrl || post.articleUrl || post.sourceUrl;
  const applyType = applyLink || post.directApplyUrl ? "direct" : "listing";
  const tableCompany = getTableValue($, content, /^company$/i);
  const companyMatch = title.match(/^(.+?)\s+(?:recruitment|hiring)\b/i);
  const company = tableCompany || (companyMatch ? companyMatch[1].replace(/\s+20\d{2}\s*$/, "").trim() : title.split(/\s+/)[0]);
  const role = getTableValue($, content, /^(?:job role|position|designation)$/i) || title;
  const category = inferCategory(role, `${summary} ${articleText}`);
  const postedDate = new Date(post.postedAt);
  const ageDays = Math.max(0, Math.floor((Date.now() - postedDate.getTime()) / 86400000));
  const posted = ageDays === 0 ? "Today" : ageDays === 1 ? "Yesterday" : `${ageDays} days ago`;
  const workInfo = `${title} ${summary} ${articleText.slice(0, 1000)}`;
  const workMode = /\bremote\b/i.test(workInfo) ? "Remote" :
    /\bhybrid\b/i.test(workInfo) ? "Hybrid" : "Not specified";
  const listedType = getTableValue($, content, /^(?:employment type|job type|job nature)$/i);
  const type = /\bintern(?:ship)?\b/i.test(title) ? "Internship" : listedType || "Not specified";
  const description = (summary || articleText).replace(/\s+/g, " ").trim().slice(0, 260);

  return {
    id: `telegram-${post.id}`,
    company: company || CHANNEL_NAME,
    initials: (company || CHANNEL_NAME).slice(0, 1).toUpperCase(),
    color: ["lilac", "blue", "coral", "mint", "orange", "green"][Number(post.id) % 6],
    role,
    category,
    location: inferLocation(title, `${post.text} ${summary} ${articleText}`),
    workMode,
    type,
    salary: inferSalary($, content, articleText, summary),
    posted,
    postedAt: post.postedAt,
    postedDays: ageDays,
    description,
    tags: inferTags(post.text, title, category),
    applyUrl,
    applyType,
    sourceUrl: post.sourceUrl,
    featured: false,
  };
}

async function fetchHtml(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "FirstStepJobBoard/1.0 (public Telegram channel feed sync)",
      Accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Feed request failed with HTTP ${response.status}`);
  }
  return response.text();
}

async function processPost(post, articleErrors) {
  if (articleCache.has(post.id)) {
    return articleCache.get(post.id);
  }

  let articleHtml = "";
  let articleFailed = false;
  if (post.articleUrl) {
    try {
      articleHtml = await fetchHtml(post.articleUrl);
    } catch (error) {
      articleFailed = true;
      articleErrors.push(post.id);
      console.warn(`Could not read article for Telegram post ${post.id}: ${error.message}`);
    }
  }

  const job = parseJobArticle(post, articleHtml);
  if (!articleFailed) articleCache.set(post.id, job);
  return job;
}

async function mapWithLimit(items, concurrency, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await callback(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function syncJobs() {
  if (activeSync) return activeSync;
  state.lastAttemptAt = new Date().toISOString();
  state.error = null;

  activeSync = (async () => {
    try {
      const html = await fetchHtml(CHANNEL_URL);
      const posts = parseTelegramPosts(html);
      const recentPosts = posts.filter(post =>
        Date.now() - Date.parse(post.postedAt) <= MAX_JOB_AGE_DAYS * 86400000
      );
      const articleErrors = [];
      const jobs = await mapWithLimit(recentPosts, 4, post => processPost(post, articleErrors));
      state.jobs = jobs.filter(Boolean).sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt));
      state.lastSyncedAt = new Date().toISOString();
      state.error = articleErrors.length
        ? `Could not read ${articleErrors.length} linked job article${articleErrors.length === 1 ? "" : "s"}; some details may be incomplete.`
        : null;

      const activeIds = new Set(recentPosts.map(post => post.id));
      for (const id of articleCache.keys()) {
        if (!activeIds.has(id)) articleCache.delete(id);
      }
    } catch (error) {
      state.error = error.message;
      console.error(`Telegram job sync failed: ${error.message}`);
    } finally {
      activeSync = null;
    }
    return getJobsSnapshot();
  })();

  return activeSync;
}

function getJobsSnapshot() {
  return {
    jobs: state.jobs,
    lastSyncedAt: state.lastSyncedAt,
    lastAttemptAt: state.lastAttemptAt,
    error: state.error,
    source: CHANNEL_NAME,
    sourceUrl: CHANNEL_POST_URL,
  };
}

async function getJobs() {
  if (!state.lastSyncedAt || Date.now() - Date.parse(state.lastSyncedAt) >= SYNC_INTERVAL_MS) {
    await syncJobs();
  }
  return getJobsSnapshot();
}

function startPolling() {
  if (refreshTimer) return;
  syncJobs();
  refreshTimer = setInterval(() => {
    syncJobs();
  }, SYNC_INTERVAL_MS);
  if (typeof refreshTimer.unref === "function") refreshTimer.unref();
}

module.exports = {
  getJobs,
  getJobsSnapshot,
  parseTelegramPosts,
  parseJobArticle,
  syncJobs,
  startPolling,
};
