import fs from 'node:fs';
import path from 'node:path';

const REPO = 'BUGrockLauncher/BUGrockLauncher';
const ROOT = process.cwd();
const INDEX_PATH = path.join(ROOT, 'index.html');
const SITEMAP_PATH = path.join(ROOT, 'public', 'sitemap.xml');

const headers = {
  'Accept': 'application/vnd.github.v3+json',
  'User-Agent': 'BUGrockLauncher-Website-Sync'
};

if (process.env.GITHUB_TOKEN) {
  headers['Authorization'] = `Bearer ${process.env.GITHUB_TOKEN}`;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}`);
  }
  return res.json();
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function replaceById(html, id, newText) {
  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(<[^>]*\\bid=["']${escapedId}["'][^>]*>)([\\s\\S]*?)(<\\/[^>]+>)`, 'g');
  return html.replace(regex, `$1${newText}$3`);
}

function replaceHrefById(html, id, newHref) {
  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(<a\\b[^>]*\\bid=["']${escapedId}["'][^>]*\\bhref=["'])([^"']*)(["'][^>]*>)`, 'g');
  return html.replace(regex, `$1${newHref}$3`);
}

async function main() {
  const requestedTag = (process.env.RELEASE_TAG || '').trim();
  let releases = [];

  try {
    releases = await fetchJson(`https://api.github.com/repos/${REPO}/releases?per_page=100`);
  } catch (err) {
    console.warn(`[sync-release] Warning: could not fetch releases (${err.message}). Keeping existing static values.`);
    return;
  }

  if (!Array.isArray(releases) || releases.length === 0) {
    console.warn('[sync-release] No releases found. Keeping existing static values.');
    return;
  }

  let latest = null;
  if (requestedTag) {
    latest = releases.find((r) => r.tag_name === requestedTag);
  }
  if (!latest) {
    latest = releases.find((r) => !r.draft && !r.prerelease) || releases[0];
  }

  if (!latest || !latest.tag_name) {
    console.warn('[sync-release] Could not resolve latest release tag.');
    return;
  }

  const tag = latest.tag_name;
  const assets = Array.isArray(latest.assets) ? latest.assets : [];
  const fullAsset = assets.find((a) => /full/i.test(a.name) && /\.zip$/i.test(a.name));
  const liteAsset = assets.find((a) => /lite/i.test(a.name) && /\.zip$/i.test(a.name));

  const fullMB = fullAsset?.size ? formatMB(fullAsset.size) : '73.3 MB';
  const liteMB = liteAsset?.size ? formatMB(liteAsset.size) : '10.2 MB';
  const fullUrl = fullAsset?.browser_download_url || `https://github.com/${REPO}/releases/download/${tag}/BUGrock-Launcher-${tag}-Full-Standalone-win-x64.zip`;
  const liteUrl = liteAsset?.browser_download_url || `https://github.com/${REPO}/releases/download/${tag}/BUGrock-Launcher-${tag}-Lite-win-x64.zip`;

  let totalDownloads = 0;
  for (const rel of releases) {
    if (Array.isArray(rel.assets)) {
      for (const asset of rel.assets) {
        totalDownloads += Number(asset.download_count) || 0;
      }
    }
  }

  let html = fs.readFileSync(INDEX_PATH, 'utf8');

  html = replaceById(html, 'nav-download-btn', `Download ${tag}`);
  html = replaceById(html, 'main-download-label', `⬇ DOWNLOAD ${tag} (WINDOWS x64)`);
  html = replaceById(html, 'live-latest-version', tag);
  html = replaceById(html, 'live-release-tag', tag);
  html = replaceById(html, 'live-editions-size', `Full (${fullMB}) &amp; Lite (${liteMB})`);
  html = replaceById(html, 'editions-heading-version', tag);
  html = replaceById(html, 'full-edition-size', `~${fullMB} ZIP`);
  html = replaceById(html, 'lite-edition-size', `~${liteMB} ZIP`);
  html = replaceById(html, 'full-download-label', `⬇ DOWNLOAD FULL STANDALONE (${tag})`);
  html = replaceById(html, 'lite-download-label', `⬇ DOWNLOAD LITE EDITION (${tag})`);
  html = replaceById(html, 'cta-release-label', `⬇ VIEW ALL ${tag} RELEASES ON GITHUB`);
  html = replaceById(html, 'cta-full-size', `~${fullMB}`);
  html = replaceById(html, 'cta-lite-size', `~${liteMB}`);
  html = replaceById(html, 'faq-full-size', `Full Standalone (~${fullMB})`);
  html = replaceById(html, 'faq-lite-size', `Lite Edition (~${liteMB})`);

  if (totalDownloads > 0) {
    html = replaceById(html, 'live-total-downloads', `${totalDownloads.toLocaleString('en-US')} Total Downloads`);
  } else {
    html = replaceById(html, 'live-total-downloads', `Verified ${tag} Builds`);
  }

  html = replaceHrefById(html, 'full-download-btn', fullUrl);
  html = replaceHrefById(html, 'lite-download-btn', liteUrl);

  fs.writeFileSync(INDEX_PATH, html, 'utf8');

  if (fs.existsSync(SITEMAP_PATH)) {
    const releaseDate = (latest.published_at || new Date().toISOString()).slice(0, 10);
    let sitemap = fs.readFileSync(SITEMAP_PATH, 'utf8');
    sitemap = sitemap.replace(/<lastmod>[^<]*<\/lastmod>/g, `<lastmod>${releaseDate}</lastmod>`);
    fs.writeFileSync(SITEMAP_PATH, sitemap, 'utf8');
  }

  console.log(`[sync-release] Synced ${tag} | Full: ${fullMB} | Lite: ${liteMB} | Total Downloads: ${totalDownloads}`);
}

main().catch((err) => {
  console.warn(`[sync-release] Unexpected error: ${err.message}`);
});
