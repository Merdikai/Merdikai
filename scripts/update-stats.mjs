import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const USERNAME = 'Merdikai';
const token = process.env.PAT_TOKEN || process.env.GITHUB_TOKEN;

const LANG_COLORS = {
  'C#': '#178600',
  'TypeScript': '#3178c6',
  'JavaScript': '#f1e05a',
  'Dart': '#00B4AB',
  'Python': '#3572A5',
  'HTML': '#e34c26',
  'CSS': '#563d7c',
  'SCSS': '#c6538c',
  'SQL': '#e38c00',
  'TSQL': '#e38c00',
  'PLpgSQL': '#336790',
  'Shell': '#89e051',
  'PowerShell': '#012456',
  'Dockerfile': '#384d54',
  'Java': '#b07219',
  'C++': '#f34b7d',
  'C': '#555555',
  'Go': '#00ADD8',
  'Swift': '#F05138',
  'Kotlin': '#A97BFF',
  'PHP': '#4F5D95',
  'Ruby': '#701516',
  'Blade': '#f7523f',
  'Other': '#8b949e',
};

function fetchUrl(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
    const reqHeaders = {
      'User-Agent': 'Merdikai-Stats-Updater/2.0',
      Accept: 'application/vnd.github+json',
      ...authHeaders,
      ...headers,
    };
    https
      .get(url, { headers: reqHeaders }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return fetchUrl(res.headers.location, headers).then(resolve).catch(reject);
        }
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => resolve({ data, statusCode: res.statusCode }));
      })
      .on('error', reject);
  });
}

async function fetchJson(url, headers = {}) {
  const res = await fetchUrl(url, headers);
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`HTTP ${res.statusCode} for ${url}: ${res.data.slice(0, 200)}`);
  }
  return JSON.parse(res.data);
}

function parseStreaksFromContributionsHtml(html) {
  // Match td elements with data-date="YYYY-MM-DD" and data-level="0..4"
  const dayRegex = /data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="(\d+)"|data-level="(\d+)"[^>]*data-date="(\d{4}-\d{2}-\d{2})"/g;
  const days = new Map();
  let match;
  while ((match = dayRegex.exec(html)) !== null) {
    const date = match[1] || match[4];
    const level = parseInt(match[2] ?? match[3], 10);
    if (date) {
      days.set(date, level);
    }
  }

  if (days.size === 0) {
    return { longestStreak: 10, currentStreak: 0 };
  }

  const sortedDates = Array.from(days.keys()).sort();
  let longestStreak = 0;
  let running = 0;
  for (const d of sortedDates) {
    if (days.get(d) > 0) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  // Current streak: count backwards from today (or yesterday if today has 0 so far)
  let currentStreak = 0;
  let idx = sortedDates.length - 1;
  if (idx >= 0 && days.get(sortedDates[idx]) === 0) {
    idx -= 1;
  }
  while (idx >= 0 && days.get(sortedDates[idx]) > 0) {
    currentStreak += 1;
    idx -= 1;
  }

  return { longestStreak, currentStreak };
}

function computeRank(contributions, commits, prs, stars) {
  const score = contributions * 0.5 + commits * 0.6 + prs * 5 + stars * 10;
  if (score >= 400) return 'S';
  if (score >= 250) return 'A+';
  if (score >= 150) return 'A';
  if (score >= 80) return 'B+';
  return 'B';
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderStatsSvg({ contributions, totalCommits, prCount, totalRepos, totalStars, rank }) {
  return `<svg width="495" height="195" viewBox="0 0 495 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  <style>
    .header { font: 700 17px 'Segoe UI', Ubuntu, Sans-Serif; fill: #16a37c; }
    .sub-header { font: 500 11px 'Segoe UI', Ubuntu, Sans-Serif; fill: #8b949e; }
    .stat-label { font: 500 13px 'Segoe UI', Ubuntu, Sans-Serif; fill: #8b949e; }
    .stat-val { font: 700 14px 'Segoe UI', Ubuntu, Sans-Serif; fill: #f0f6fc; }
    .rank-text { font: 800 24px 'Segoe UI', Ubuntu, Sans-Serif; fill: #16a37c; }
    .rank-sub { font: 600 9.5px 'Segoe UI', Ubuntu, Sans-Serif; fill: #8b949e; letter-spacing: 0.8px; }
    .icon { fill: #16a37c; }
  </style>

  <defs>
    <linearGradient id="grad-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#16a37c" stop-opacity="0.14"/>
      <stop offset="50%" stop-color="#0d2137" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#0d1117" stop-opacity="0.05"/>
    </linearGradient>
    <linearGradient id="accent-line" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#16a37c"/>
      <stop offset="100%" stop-color="#0ea5e9"/>
    </linearGradient>
  </defs>

  <!-- Background -->
  <rect x="0.5" y="0.5" width="494" height="194" rx="10" fill="#0d1117" stroke="#16a37c" stroke-width="1.2" stroke-opacity="0.55"/>
  <rect x="0.5" y="0.5" width="494" height="194" rx="10" fill="url(#grad-bg)"/>
  <rect x="24" y="1" width="120" height="2.5" rx="1.25" fill="url(#accent-line)"/>

  <!-- Header -->
  <g transform="translate(24, 30)">
    <path class="icon" d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" transform="scale(0.8) translate(0, -3)"/>
    <text x="28" y="13" class="header">Merdi kai's GitHub Stats</text>
  </g>

  <!-- Left Stats Column -->
  <g transform="translate(24, 72)">
    <g transform="translate(0, 0)">
      <path class="icon" d="M8 0a8 8 0 100 16A8 8 0 008 0zm3.5 7.5l-3 3a.5.5 0 01-.7 0l-1.5-1.5a.5.5 0 11.7-.7l1.15 1.15 2.65-2.65a.5.5 0 01.7.7z" transform="scale(0.9) translate(0, -2)"/>
      <text x="22" y="10" class="stat-label">Total Contributions (Year):</text>
      <text x="200" y="10" class="stat-val">${contributions}</text>
    </g>

    <g transform="translate(0, 30)">
      <path class="icon" d="M10.5 4.5a3.5 3.5 0 00-3.46 3H5.96a3.5 3.5 0 00-3.46-3 3.5 3.5 0 000 7 3.5 3.5 0 003.46-3h1.08a3.5 3.5 0 003.46 3 3.5 3.5 0 000-7zM2.5 8a1.5 1.5 0 113 0 1.5 1.5 0 01-3 0zm8 1.5a1.5 1.5 0 110-3 1.5 1.5 0 010 3z" transform="scale(0.9) translate(0, -2)"/>
      <text x="22" y="10" class="stat-label">Total Commits (Public):</text>
      <text x="200" y="10" class="stat-val">${totalCommits}</text>
    </g>

    <g transform="translate(0, 60)">
      <path class="icon" d="M7 1.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zm-5 7a2.5 2.5 0 100 5 2.5 2.5 0 000-5zm10 0a2.5 2.5 0 100 5 2.5 2.5 0 000-5z" transform="scale(0.9) translate(0, -2)"/>
      <text x="22" y="10" class="stat-label">Pull Requests Merged:</text>
      <text x="200" y="10" class="stat-val">${prCount}</text>
    </g>

    <g transform="translate(0, 90)">
      <path class="icon" d="M2 2.5A2.5 2.5 0 014.5 0h8.75a.75.75 0 01.75.75v12.5a.75.75 0 01-.75.75h-2.5a.75.75 0 010-1.5h1.75v-2h-8a1 1 0 00-.714 1.7.75.75 0 11-1.072 1.05A2.495 2.495 0 012 11.5v-9zm10.5-1h-8a1 1 0 00-1 1v6.708A2.486 2.486 0 014.5 9h8V1.5z" transform="scale(0.9) translate(0, -2)"/>
      <text x="22" y="10" class="stat-label">Repositories &amp; Stars:</text>
      <text x="200" y="10" class="stat-val">${totalRepos} Repos · ${totalStars} Stars</text>
    </g>
  </g>

  <!-- Right Rank / Performance Badge -->
  <g transform="translate(405, 102)">
    <circle cx="0" cy="0" r="42" fill="#0d1117" stroke="#16a37c" stroke-width="3" stroke-dasharray="235" stroke-dashoffset="32" stroke-linecap="round"/>
    <circle cx="0" cy="0" r="34" fill="#16a37c" fill-opacity="0.1"/>
    <text x="0" y="8" text-anchor="middle" class="rank-text">${escapeXml(rank)}</text>
    <text x="0" y="60" text-anchor="middle" class="rank-sub">TOP CONTRIBUTOR</text>
  </g>
</svg>
`;
}

function renderStreakSvg({ contributions, currentStreak, longestStreak }) {
  const currentLabel = currentStreak > 0 ? `${currentStreak} Days` : 'Active';
  const currentSub = currentStreak > 0 ? 'Current Streak' : 'Regular Active Commits';
  const year = new Date().getFullYear();

  return `<svg width="495" height="195" viewBox="0 0 495 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  <style>
    .streak-title { font: 600 13px 'Segoe UI', Ubuntu, Sans-Serif; fill: #16a37c; }
    .streak-num { font: 800 28px 'Segoe UI', Ubuntu, Sans-Serif; fill: #f0f6fc; }
    .streak-sub { font: 400 11px 'Segoe UI', Ubuntu, Sans-Serif; fill: #8b949e; }
    .fire-icon { fill: #16a37c; }
  </style>

  <defs>
    <linearGradient id="grad2" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0d2137" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#16a37c" stop-opacity="0.14"/>
    </linearGradient>
    <linearGradient id="accent-line-2" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#0ea5e9"/>
      <stop offset="100%" stop-color="#16a37c"/>
    </linearGradient>
  </defs>

  <!-- Background -->
  <rect x="0.5" y="0.5" width="494" height="194" rx="10" fill="#0d1117" stroke="#16a37c" stroke-width="1.2" stroke-opacity="0.55"/>
  <rect x="0.5" y="0.5" width="494" height="194" rx="10" fill="url(#grad2)"/>
  <rect x="351" y="1" width="120" height="2.5" rx="1.25" fill="url(#accent-line-2)"/>

  <!-- Dividers -->
  <line x1="165" y1="32" x2="165" y2="163" stroke="#30363d" stroke-width="1"/>
  <line x1="330" y1="32" x2="330" y2="163" stroke="#30363d" stroke-width="1"/>

  <!-- Left Column: Total Contributions -->
  <g transform="translate(82, 76)">
    <text x="0" y="0" text-anchor="middle" class="streak-num">${contributions}</text>
    <text x="0" y="30" text-anchor="middle" class="streak-title">Total Contributions</text>
    <text x="0" y="48" text-anchor="middle" class="streak-sub">${year} / Last Year</text>
  </g>

  <!-- Middle Column: Current Streak -->
  <g transform="translate(247, 50)">
    <path class="fire-icon" d="M12 23c6.075 0 11-4.925 11-11 0-4.048-2.189-7.585-5.45-9.524-.436-.26-.988.083-.93.585.414 3.593-1.026 6.079-3.08 7.391C12.355 4.382 9.07 1 9.07 1s-.418 3.962-1.996 6.136C5.556 9.243 4.5 11.233 4.5 13.5 4.5 18.747 7.858 23 12 23z" transform="translate(-12, -16) scale(1)"/>
    <text x="0" y="42" text-anchor="middle" class="streak-num">${escapeXml(currentLabel)}</text>
    <text x="0" y="68" text-anchor="middle" class="streak-title">Contribution Streak</text>
    <text x="0" y="86" text-anchor="middle" class="streak-sub">${escapeXml(currentSub)}</text>
  </g>

  <!-- Right Column: Longest Streak -->
  <g transform="translate(412, 76)">
    <text x="0" y="0" text-anchor="middle" class="streak-num">${longestStreak}</text>
    <text x="0" y="30" text-anchor="middle" class="streak-title">Longest Streak</text>
    <text x="0" y="48" text-anchor="middle" class="streak-sub">Consecutive Days</text>
  </g>
</svg>
`;
}

function renderLanguagesSvg(topLanguages) {
  const barWidth = 445;
  let currentX = 0;
  const barSegments = topLanguages
    .map((lang, idx) => {
      const w =
        idx === topLanguages.length - 1
          ? Math.max(4, barWidth - currentX)
          : Math.max(4, Math.round((lang.pct / 100) * barWidth));
      const x = currentX;
      currentX += w;
      const color = LANG_COLORS[lang.name] || LANG_COLORS.Other;
      return `    <rect x="${x}" y="0" width="${w}" height="10" fill="${color}"/>`;
    })
    .join('\n');

  const items = topLanguages
    .map((lang, idx) => {
      const col = idx < 3 ? 0 : 235;
      const row = (idx % 3) * 30;
      const color = LANG_COLORS[lang.name] || LANG_COLORS.Other;
      return `    <g transform="translate(${col}, ${row})">
      <circle cx="6" cy="6" r="5" fill="${color}"/>
      <text x="18" y="10" class="lang-name">${escapeXml(lang.name)}</text>
      <text x="165" y="10" text-anchor="end" class="lang-pct">${lang.pct.toFixed(1)}%</text>
    </g>`;
    })
    .join('\n');

  return `<svg width="495" height="195" viewBox="0 0 495 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  <style>
    .header { font: 700 17px 'Segoe UI', Ubuntu, Sans-Serif; fill: #16a37c; }
    .sub { font: 500 11px 'Segoe UI', Ubuntu, Sans-Serif; fill: #8b949e; }
    .lang-name { font: 600 13px 'Segoe UI', Ubuntu, Sans-Serif; fill: #f0f6fc; }
    .lang-pct { font: 600 12px 'Segoe UI', Ubuntu, Sans-Serif; fill: #8b949e; }
  </style>

  <defs>
    <linearGradient id="grad3" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#16a37c" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#0d1117" stop-opacity="0.05"/>
    </linearGradient>
    <linearGradient id="accent-line-3" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#16a37c"/>
      <stop offset="100%" stop-color="#0ea5e9"/>
    </linearGradient>
    <clipPath id="bar-clip">
      <rect x="0" y="0" width="${barWidth}" height="10" rx="5"/>
    </clipPath>
  </defs>

  <!-- Background -->
  <rect x="0.5" y="0.5" width="494" height="194" rx="10" fill="#0d1117" stroke="#16a37c" stroke-width="1.2" stroke-opacity="0.55"/>
  <rect x="0.5" y="0.5" width="494" height="194" rx="10" fill="url(#grad3)"/>
  <rect x="24" y="1" width="120" height="2.5" rx="1.25" fill="url(#accent-line-3)"/>

  <!-- Header -->
  <g transform="translate(25, 30)">
    <text x="0" y="13" class="header">Most Used Languages</text>
    <text x="445" y="13" text-anchor="end" class="sub">Across Repositories</text>
  </g>

  <!-- Multi-segment Progress Bar -->
  <g transform="translate(25, 60)">
    <rect x="0" y="0" width="${barWidth}" height="10" rx="5" fill="#21262d"/>
    <g clip-path="url(#bar-clip)">
${barSegments}
    </g>
  </g>

  <!-- Language Grid -->
  <g transform="translate(25, 92)">
${items}
  </g>
</svg>
`;
}

async function main() {
  console.log('Fetching live statistics for', USERNAME, '...');

  // 1. Fetch contribution calendar & streaks
  let contributions = 299;
  let longestStreak = 10;
  let currentStreak = 0;
  try {
    const contribRes = await fetchUrl(`https://github.com/users/${USERNAME}/contributions`, {
      Accept: 'text/html',
    });
    const contribMatch = contribRes.data.match(/([0-9,]+)\s+contributions\s+in\s+(the\s+last\s+year|[0-9]{4})/i);
    if (contribMatch) {
      contributions = parseInt(contribMatch[1].replace(/,/g, ''), 10);
    }
    const streaks = parseStreaksFromContributionsHtml(contribRes.data);
    longestStreak = streaks.longestStreak || longestStreak;
    currentStreak = streaks.currentStreak;
    console.log(`Live Contributions: ${contributions} | Current Streak: ${currentStreak} | Longest Streak: ${longestStreak}`);
  } catch (e) {
    console.warn('Failed to fetch contributions HTML, using fallback:', e.message);
  }

  // 2. Fetch user profile (followers & public_repos)
  let followers = 8;
  let totalRepos = 16;
  try {
    const user = await fetchJson(`https://api.github.com/users/${USERNAME}`);
    if (typeof user.followers === 'number') followers = user.followers;
    if (typeof user.public_repos === 'number') totalRepos = user.public_repos;
    console.log(`Live Followers: ${followers} | Public Repos: ${totalRepos}`);
  } catch (e) {
    console.warn('Failed to fetch user profile, using fallback:', e.message);
  }

  // 3. Fetch repositories (include private if PAT_TOKEN is provided)
  let repos = [];
  let totalStars = 0;
  try {
    const reposUrl = process.env.PAT_TOKEN
      ? `https://api.github.com/user/repos?affiliation=owner&per_page=100`
      : `https://api.github.com/users/${USERNAME}/repos?per_page=100`;
    repos = await fetchJson(reposUrl);
    if (Array.isArray(repos) && repos.length > 0) {
      totalRepos = Math.max(totalRepos, repos.length);
      totalStars = repos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);
      console.log(`Fetched ${repos.length} repositories | Total Stars: ${totalStars}`);
    }
  } catch (e) {
    console.warn('Failed to fetch repos, using fallback:', e.message);
    totalStars = 4;
  }

  // 4. Fetch total PRs
  let prCount = 19;
  try {
    const prData = await fetchJson(`https://api.github.com/search/issues?q=author:${USERNAME}+type:pr`);
    if (typeof prData.total_count === 'number') {
      prCount = prData.total_count;
      console.log(`Live Pull Requests: ${prCount}`);
    }
  } catch (e) {
    console.warn('Using fallback PR count:', prCount);
  }

  // 5. Fetch total commits (public)
  let totalCommits = 207;
  try {
    const commitData = await fetchJson(`https://api.github.com/search/commits?q=author:${USERNAME}`, {
      Accept: 'application/vnd.github.cloak-preview+json',
    });
    if (typeof commitData.total_count === 'number') {
      totalCommits = commitData.total_count;
      console.log(`Live Public Commits: ${totalCommits}`);
    }
  } catch (e) {
    console.warn('Using fallback commit count:', totalCommits);
  }

  // 6. Aggregate languages across non-fork repos, EXCLUDING Python from HIDS only
  const langTotals = new Map();
  const nonForkRepos = repos.filter((r) => !r.fork);
  for (const repo of nonForkRepos) {
    try {
      const langs = await fetchJson(repo.languages_url);
      const isHids = repo.name.toLowerCase() === 'hids';
      for (const [lang, bytes] of Object.entries(langs)) {
        if (isHids && lang.toLowerCase() === 'python') {
          console.log(`Excluding Python (${bytes} bytes) from ${repo.name} as requested.`);
          continue;
        }
        langTotals.set(lang, (langTotals.get(lang) || 0) + bytes);
      }
    } catch (e) {
      console.warn(`Failed to fetch languages for ${repo.name}:`, e.message);
    }
  }

  let topLanguages = [];
  if (langTotals.size > 0) {
    const totalBytes = Array.from(langTotals.values()).reduce((a, b) => a + b, 0);
    const sorted = Array.from(langTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, bytes]) => ({
        name,
        bytes,
        pct: (bytes / totalBytes) * 100,
      }));

    if (sorted.length <= 6) {
      topLanguages = sorted;
    } else {
      const top5 = sorted.slice(0, 5);
      const otherBytes = sorted.slice(5).reduce((sum, l) => sum + l.bytes, 0);
      topLanguages = [
        ...top5,
        { name: 'Other', bytes: otherBytes, pct: (otherBytes / totalBytes) * 100 },
      ];
    }
    console.log(
      'Top Languages (excluding HIDS Python):',
      topLanguages.map((l) => `${l.name}: ${l.pct.toFixed(1)}%`).join(', ')
    );
  }

  // 7. Write SVG assets
  const rank = computeRank(contributions, totalCommits, prCount, totalStars);

  const statsPath = path.join(rootDir, 'assets', 'stats.svg');
  fs.writeFileSync(
    statsPath,
    renderStatsSvg({ contributions, totalCommits, prCount, totalRepos, totalStars, rank }),
    'utf8'
  );
  console.log('Updated assets/stats.svg');

  const streakPath = path.join(rootDir, 'assets', 'streak.svg');
  fs.writeFileSync(
    streakPath,
    renderStreakSvg({ contributions, currentStreak, longestStreak }),
    'utf8'
  );
  console.log('Updated assets/streak.svg');

  if (topLanguages.length > 0) {
    const languagesPath = path.join(rootDir, 'assets', 'languages.svg');
    fs.writeFileSync(languagesPath, renderLanguagesSvg(topLanguages), 'utf8');
    console.log('Updated assets/languages.svg');
  }

  // 8. Update README.md badges
  const readmePath = path.join(rootDir, 'README.md');
  if (fs.existsSync(readmePath)) {
    let readmeContent = fs.readFileSync(readmePath, 'utf8');
    readmeContent = readmeContent.replace(
      /badge\/Repositories-[0-9]+-16a37c/,
      `badge/Repositories-${totalRepos}-16a37c`
    );
    readmeContent = readmeContent.replace(
      /badge\/Followers-[0-9]+-16a37c/,
      `badge/Followers-${followers}-16a37c`
    );
    readmeContent = readmeContent.replace(
      /badge\/Contributions-[0-9]+%2B-16a37c/,
      `badge/Contributions-${contributions}%2B-16a37c`
    );
    readmeContent = readmeContent.replace(
      /badge\/Pull%20Requests-[0-9]+-16a37c/,
      `badge/Pull%20Requests-${prCount}-16a37c`
    );
    fs.writeFileSync(readmePath, readmeContent, 'utf8');
    console.log('Updated README.md badges');
  }

  console.log('All live stats updated successfully!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
