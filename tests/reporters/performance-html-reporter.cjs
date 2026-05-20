const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');

const DEFAULT_OUTPUT_FILE = 'docs/performance-report.html';
const ENDPOINT_TIMEOUT_MS = 10_000;
const ENDPOINT_BUDGET_MS = 2_000;
const SLOW_WORKFLOW_MS = 10_000;

const COLORS = {
  auth: '#7dd3fc',
  blockers: '#f87171',
  templates: '#55a7ff',
  clients: '#2dd4e6',
  onboarding: '#48d597',
  'onboarding-manager': '#a78bfa',
  'full-onboarding': '#fb7185',
  users: '#f7b32b',
  smoke: '#8da2bd',
  default: '#c084fc',
  green: '#4bd79d',
  cyan: '#2dd4e6',
  blue: '#55a7ff',
  purple: '#c084fc',
  yellow: '#f7d154',
  slate: '#8da2bd',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function average(values) {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function positiveNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[clamp(index, 0, sorted.length - 1)];
}

function formatDuration(ms) {
  if (!Number.isFinite(ms)) return 'n/a';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return '0.0%';
  return `${value.toFixed(1)}%`;
}

function truncate(value, maxLength = 48) {
  const text = String(value ?? '');
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}...`;
}

function toRelativePath(file) {
  return path.relative(process.cwd(), file).replace(/\\/g, '/');
}

function fileLabel(file) {
  return path.basename(file).replace(/\.spec\.[jt]sx?$/, '');
}

function finalAttempt(record) {
  return record.attempts[record.attempts.length - 1];
}

function finalStatus(record) {
  return finalAttempt(record)?.status || 'unknown';
}

function isPassed(record) {
  return finalStatus(record) === 'passed';
}

function isSkipped(record) {
  return finalStatus(record) === 'skipped';
}

function isFlaky(record) {
  if (!isPassed(record) || record.attempts.length <= 1) return false;
  return record.attempts.slice(0, -1).some((attempt) => attempt.status !== 'passed');
}

function getBaseURL(config) {
  if (process.env.PLAYWRIGHT_BASE_URL?.trim()) {
    return process.env.PLAYWRIGHT_BASE_URL.trim();
  }

  for (const project of config.projects || []) {
    if (project.use?.baseURL) return String(project.use.baseURL);
  }

  return 'http://localhost:3000';
}

function firstEnv(...names) {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return '';
}

function joinUrl(baseURL, resourcePath) {
  return new URL(resourcePath.replace(/^\//, ''), `${baseURL.replace(/\/$/, '')}/`).toString();
}

function getApiBaseURL(baseURL) {
  return process.env.PLAYWRIGHT_API_BASE_URL?.trim() || joinUrl(baseURL, '/api/backend');
}

function getBackendBaseURL() {
  return (
    process.env.PERF_BACKEND_BASE_URL?.trim()
    || process.env.NEXT_PUBLIC_API_BASE_URL?.trim()
    || 'http://localhost:8080'
  );
}

function areaKey(group) {
  const value = String(group || '').toLowerCase();
  if (value.includes('auth')) return 'auth';
  if (value.includes('blocker')) return 'blockers';
  if (value.includes('client onboarding')) return 'onboarding';
  if (value.includes('full-onboarding')) return 'full-onboarding';
  if (value.includes('onboarding-manager')) return 'onboarding-manager';
  if (value.includes('client')) return 'clients';
  if (value.includes('template')) return 'templates';
  if (value.includes('user')) return 'users';
  if (value.includes('smoke')) return 'smoke';
  return 'default';
}

function areaColor(group) {
  return COLORS[areaKey(group)] || COLORS.default;
}

function buildEndpointChecks(baseURL) {
  const apiBaseURL = getApiBaseURL(baseURL);
  const backendBaseURL = getBackendBaseURL();

  return [
    { label: 'Frontend health', url: joinUrl(baseURL, '/api/health') },
    {
      label: 'Backend health',
      url: joinUrl(backendBaseURL, '/health'),
      fallbackUrl: 'http://localhost:8080/health',
    },
    { label: 'Clients API', url: joinUrl(apiBaseURL, '/clients?limit=10&offset=0'), requiresAdminUser: true },
    { label: 'Templates API', url: joinUrl(apiBaseURL, '/onboarding-templates?limit=10&offset=0'), requiresAdminUser: true },
    { label: 'Phases API', url: joinUrl(apiBaseURL, '/phase-templates'), requiresAdminUser: true },
    { label: 'Steps API', url: joinUrl(apiBaseURL, '/step-templates'), requiresAdminUser: true },
  ];
}

function cookieHeaderFromSetCookie(setCookie) {
  if (!setCookie) return '';
  return setCookie
    .split(/,(?=[^;,]+=)/)
    .map((cookie) => cookie.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

async function loginForAdminAuth(url) {
  const email = firstEnv('PW_MEDIDO_ADMIN_EMAIL', 'PW_ADMIN_EMAIL') || 'seed.admin@local.dev';
  const password = firstEnv('PW_MEDIDO_ADMIN_PASSWORD', 'PW_ADMIN_PASSWORD') || 'SeedUser123!';

  try {
    const response = await fetch(joinUrl(url, '/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) return '';

    const payload = await response.json();
    const userId = payload?.user?.user_id?.trim?.() || '';
    const cookie = cookieHeaderFromSetCookie(response.headers.get('set-cookie') || '');
    return userId || cookie ? { userId, cookie } : null;
  } catch {
    return null;
  }
}

async function resolveAdminAuth(baseURL) {
  const configuredUserId = firstEnv(
    'PW_MEDIDO_ADMIN_USER_ID',
    'PW_ADMIN_USER_ID',
    'NEXT_PUBLIC_DEV_USER_ID',
  );
  if (configuredUserId) return { userId: configuredUserId, cookie: '' };

  return (
    await loginForAdminAuth(getApiBaseURL(baseURL))
    || await loginForAdminAuth(getBackendBaseURL())
    || { userId: '', cookie: '' }
  );
}

async function timedFetch(check, adminAuth) {
  if (check.requiresAdminUser && !adminAuth?.userId && !adminAuth?.cookie) {
    return {
      ...check,
      skipped: true,
      ok: false,
      status: 'skipped',
      durationMs: 0,
      sizeBytes: 0,
      error: 'PW_ADMIN_USER_ID is not set.',
    };
  }

  const headers = {};
  if (check.requiresAdminUser) {
    if (adminAuth.userId) headers['X-User-Id'] = adminAuth.userId;
    if (adminAuth.cookie) headers.Cookie = adminAuth.cookie;
  }

  const attempt = async (url) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ENDPOINT_TIMEOUT_MS);
    const start = performance.now();

    try {
      const response = await fetch(url, { headers, signal: controller.signal });
      const text = await response.text();
      return {
        url,
        ok: response.ok,
        status: response.status,
        durationMs: performance.now() - start,
        sizeBytes: Buffer.byteLength(text),
        error: response.ok ? '' : `HTTP ${response.status}`,
      };
    } catch (error) {
      return {
        url,
        ok: false,
        status: 'error',
        durationMs: performance.now() - start,
        sizeBytes: 0,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      clearTimeout(timeout);
    }
  };

  let result = await attempt(check.url);
  if (!result.ok && check.fallbackUrl && check.fallbackUrl !== check.url) {
    const fallbackResult = await attempt(check.fallbackUrl);
    if (fallbackResult.ok) result = { ...fallbackResult, fallbackUsed: true };
  }

  return { ...check, ...result };
}

function summarizeByFile(records) {
  const groups = new Map();

  for (const record of records) {
    const attempt = finalAttempt(record);
    if (!groups.has(record.file)) {
      groups.set(record.file, {
        file: record.file,
        label: fileLabel(record.file),
        total: 0,
        passed: 0,
        durationMs: 0,
        maxMs: 0,
      });
    }

    const group = groups.get(record.file);
    group.total += 1;
    group.durationMs += attempt.durationMs;
    group.maxMs = Math.max(group.maxMs, attempt.durationMs);
    if (attempt.status === 'passed') group.passed += 1;
  }

  return [...groups.values()].sort((left, right) => right.durationMs - left.durationMs);
}

function buildDurationBuckets(records) {
  const buckets = [
    { label: '<2s', min: 0, max: 2_000, midpoint: 1, count: 0 },
    { label: '2-5s', min: 2_000, max: 5_000, midpoint: 3.5, count: 0 },
    { label: '5-10s', min: 5_000, max: 10_000, midpoint: 7.5, count: 0 },
    { label: '>10s', min: 10_000, max: Infinity, midpoint: 11, count: 0 },
  ];

  for (const record of records) {
    const duration = finalAttempt(record).durationMs;
    const bucket = buckets.find((item) => duration >= item.min && duration < item.max);
    if (bucket) bucket.count += 1;
  }

  return buckets;
}

const AREA_MEANING = {
  auth: {
    title: 'Authentication and sessions',
    question: 'Can protected access be restored and cleared correctly?',
  },
  blockers: {
    title: 'Blocker management',
    question: 'Can teams open, resolve, filter, and reopen work-blocking issues?',
  },
  clients: {
    title: 'Client administration',
    question: 'Can client records and quick onboarding starts be managed from the UI?',
  },
  'full-onboarding': {
    title: 'End-to-end onboarding journey',
    question: 'Does the core workflow hold together across all major roles?',
  },
  'onboarding-manager': {
    title: 'Onboarding manager operations',
    question: 'Can managers control queues, approvals, attachments, owners, and blockers?',
  },
  onboarding: {
    title: 'Client onboarding workspace',
    question: 'Can active pipelines be started, changed, completed, and governed?',
  },
  smoke: {
    title: 'Route access smoke checks',
    question: 'Do role workspaces and protected-route boundaries load correctly?',
  },
  templates: {
    title: 'Template and catalog governance',
    question: 'Can reusable workflow definitions be created, published, edited, and versioned?',
  },
  users: {
    title: 'User and role governance',
    question: 'Can user roles, lifecycle, deletion, and active-work transfer rules be enforced?',
  },
  default: {
    title: 'Other workflow coverage',
    question: 'Additional UI behavior covered by the suite.',
  },
};

function areaMeta(label) {
  return AREA_MEANING[areaKey(label)] || AREA_MEANING.default;
}

function buildCoverageAreas(records) {
  const groups = new Map();

  for (const record of records) {
    const label = fileLabel(record.file);
    if (!groups.has(label)) {
      groups.set(label, {
        label,
        meta: areaMeta(label),
        total: 0,
        passed: 0,
        failed: 0,
        skipped: 0,
        flaky: 0,
        durations: [],
        durationMs: 0,
        slowestTitle: '',
        slowestMs: 0,
      });
    }

    const group = groups.get(label);
    const attempt = finalAttempt(record);
    const durationMs = attempt?.durationMs || 0;

    group.total += 1;
    group.durationMs += durationMs;
    group.durations.push(durationMs);
    if (durationMs > group.slowestMs) {
      group.slowestMs = durationMs;
      group.slowestTitle = record.title;
    }

    if (isPassed(record)) group.passed += 1;
    else if (isSkipped(record)) group.skipped += 1;
    else group.failed += 1;

    if (isFlaky(record)) group.flaky += 1;
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      passRate: group.total === 0 ? 0 : (group.passed / group.total) * 100,
      p95Ms: percentile(group.durations, 95),
    }))
    .sort((left, right) => {
      if (right.failed !== left.failed) return right.failed - left.failed;
      return right.durationMs - left.durationMs;
    });
}

function statusLabelForArea(area) {
  if (area.failed > 0) return 'Needs attention';
  if (area.skipped > 0) return 'Partial';
  if (area.flaky > 0) return 'Passed with retry';
  return 'Covered';
}

function statusClassForArea(area) {
  if (area.failed > 0) return 'fail';
  if (area.skipped > 0 || area.flaky > 0) return 'warn';
  return 'pass';
}

function endpointSignal(check) {
  if (check.skipped) return 'Skipped: missing admin user for authenticated endpoint.';
  if (!check.ok) return `Failing smoke check: ${check.error || check.status}`;
  if (check.durationMs > ENDPOINT_BUDGET_MS) return 'Reachable, but above the interactive-response target.';
  return 'Reachable and within the interactive-response target.';
}

function endpointStatusClass(check) {
  if (check.skipped) return 'warn';
  if (!check.ok) return 'fail';
  if (check.durationMs > ENDPOINT_BUDGET_MS) return 'warn';
  return 'pass';
}

function sortedRecordsByDuration(records) {
  return [...records].sort((left, right) => finalAttempt(right).durationMs - finalAttempt(left).durationMs);
}

function axisTicks(min, max, count) {
  if (count <= 1) return [min];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, index) => min + step * index);
}

function renderPlot({
  title,
  subtitle,
  description,
  detailsHtml = '',
  xLabel,
  yLabel,
  xMin,
  xMax,
  yMin,
  yMax,
  xTicks,
  yTicks,
  points,
  xFormatter = (value) => String(value),
  yFormatter = (value) => String(value),
  showLegend = true,
}) {
  const width = 1180;
  const height = 520;
  const margin = { top: 38, right: 38, bottom: 76, left: 96 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const safeXMax = xMax === xMin ? xMax + 1 : xMax;
  const safeYMax = yMax === yMin ? yMax + 1 : yMax;
  const scaleX = (value) => margin.left + ((value - xMin) / (safeXMax - xMin)) * plotWidth;
  const scaleY = (value) => margin.top + plotHeight - ((value - yMin) / (safeYMax - yMin)) * plotHeight;

  const xGrid = xTicks
    .map((tick) => {
      const x = scaleX(tick);
      return `
        <line x1="${x}" y1="${margin.top}" x2="${x}" y2="${margin.top + plotHeight}" class="grid" />
        <text x="${x}" y="${height - 36}" class="axis-label" text-anchor="middle">${escapeHtml(xFormatter(tick))}</text>
      `;
    })
    .join('');
  const yGrid = yTicks
    .map((tick) => {
      const y = scaleY(tick);
      return `
        <line x1="${margin.left}" y1="${y}" x2="${margin.left + plotWidth}" y2="${y}" class="grid" />
        <text x="${margin.left - 16}" y="${y + 4}" class="axis-label" text-anchor="end">${escapeHtml(yFormatter(tick))}</text>
      `;
    })
    .join('');
  const pointSvg = points
    .map((point) => {
      const x = scaleX(point.x);
      const y = scaleY(point.y);
      const radius = point.radius || 10;
      const label = point.label
        ? `<text x="${x}" y="${Math.max(margin.top + 14, y - radius - 8)}" class="point-label" text-anchor="middle">${escapeHtml(point.label)}</text>`
        : '';

      return `
        <g>
          <title>${escapeHtml(point.title || '')}</title>
          ${label}
          <circle cx="${x}" cy="${y}" r="${radius}" fill="${point.color || COLORS.green}" fill-opacity="0.88" stroke="#e6fff4" stroke-opacity="0.65" stroke-width="1.4" />
        </g>
      `;
    })
    .join('');
  const legendItems = showLegend
    ? [
        ['auth', COLORS.auth],
        ['blockers', COLORS.blockers],
        ['templates', COLORS.templates],
        ['clients', COLORS.clients],
        ['onboarding', COLORS.onboarding],
        ['manager', COLORS['onboarding-manager']],
        ['users', COLORS.users],
      ]
        .map(([label, color], index) => {
          const x = margin.left + index * 122;
          return `
            <g transform="translate(${x}, ${height - 18})">
              <circle r="5" fill="${color}" />
              <text x="12" y="4" class="axis-label">${label}</text>
            </g>
          `;
        })
        .join('')
    : '';

  return `
    <section class="plot-card">
      <div class="plot-head">
        <div>
          <span>${escapeHtml(subtitle)}</span>
          <h2>${escapeHtml(title)}</h2>
        </div>
        <p>${escapeHtml(xLabel)} / ${escapeHtml(yLabel)}</p>
      </div>
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(title)}">
        <rect x="${margin.left}" y="${margin.top}" width="${plotWidth}" height="${plotHeight}" class="plot-bg" />
        ${xGrid}
        ${yGrid}
        <line x1="${margin.left}" y1="${margin.top + plotHeight}" x2="${margin.left + plotWidth}" y2="${margin.top + plotHeight}" class="axis" />
        <line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotHeight}" class="axis" />
        <text x="${margin.left + plotWidth / 2}" y="${height - 52}" class="axis-title" text-anchor="middle">${escapeHtml(xLabel)}</text>
        <text x="28" y="${margin.top + plotHeight / 2}" class="axis-title" text-anchor="middle" transform="rotate(-90 28 ${margin.top + plotHeight / 2})">${escapeHtml(yLabel)}</text>
        ${pointSvg}
        ${legendItems}
      </svg>
      <p class="description">${escapeHtml(description)}</p>
      ${detailsHtml}
    </section>
  `;
}

function describeTest(record) {
  const title = record.title.toLowerCase();

  if (title.includes('updates, reuses, reorders, and navigates steps')) {
    return 'This is the broadest phase/step catalog workflow. It exercises editing reusable phase metadata, adding or reusing step templates, persisting step order, and navigating between the step catalog and phase detail pages. A longer runtime is expected because the test crosses multiple screens and performs several backend-backed mutations.';
  }

  if (title.includes('creates a client') && title.includes('duplicate warning')) {
    return 'This validates the client creation workflow, including form submission, duplicate-detection feedback, confirmed duplicate handling, search, and opening the newly created client detail page. Its runtime reflects both UI form work and conflict-handling logic.';
  }

  if (title.includes('adds a phase') && title.includes('reorders phases')) {
    return 'This covers the template detail workflow where an onboarding template is expanded with phases and steps. It verifies phase creation, phase reuse, direct step creation, and persisted phase reordering, which are central to the reusable onboarding-template objective.';
  }

  if (title.includes('starts onboarding, loads pipeline by id')) {
    return 'This is the main client onboarding workspace workflow. It starts onboarding from a template, loads the resulting pipeline, creates client-specific phases and steps, assigns an owner, updates phase information, and deletes a client-specific phase. It demonstrates operational use of the onboarding pipeline rather than only catalog setup.';
  }

  if (title.includes('updates task statuses') && title.includes('override phase completion')) {
    return 'This validates lifecycle behavior inside an active onboarding pipeline. It updates task statuses, verifies phase reopen behavior when work is reverted, and confirms admin override completion. This directly supports the project objective around lifecycle governance and state transition correctness.';
  }

  if (title.includes('loads a seeded client detail from dashboard navigation')) {
    return 'This checks dashboard-to-client-detail navigation using a pre-seeded client. It verifies that dashboard/list navigation reaches the correct client workspace and that client data renders successfully after route transition.';
  }

  if (title.includes('creates a user') && title.includes('duplicate conflict')) {
    return 'This verifies user administration behavior, including user creation, search, and duplicate-email conflict feedback. It supports the role and accountability portion of the system by ensuring users can be managed through the admin UI.';
  }

  if (title.includes('creates and publishes a template')) {
    return 'This validates the core template creation path. It creates an onboarding template and publishes it, proving that reusable workflow definitions can be prepared for client onboarding assignment.';
  }

  if (title.includes('edits a client from detail')) {
    return 'This checks client detail editing and confirms that the visible status badge updates after saving changes. It demonstrates that client record updates are reflected in the UI.';
  }

  if (title.includes('template metadata is invalid')) {
    return 'This is a negative validation test for the template metadata form. It confirms that invalid template data is rejected and that the user receives clear feedback instead of silently accepting bad workflow configuration.';
  }

  if (title.includes('edits published template metadata')) {
    return 'This verifies the governance rule for published templates. Instead of mutating the published record directly, editing metadata clones the template into a new draft version. This protects published workflow definitions from unsafe in-place edits.';
  }

  if (title.includes('invalid role input')) {
    return 'This negative user-management test confirms that invalid roles are rejected and surfaced through UI feedback. It supports RBAC correctness by preventing unknown or unsupported roles from entering the system.';
  }

  if (title.includes('client list quick action')) {
    return 'This validates a faster operational path: starting onboarding directly from the client list and then automatically loading the resulting pipeline on the client detail page. It demonstrates an efficient user workflow for Medido Onboarding Manager users.';
  }

  if (title.includes('active client without a current instance')) {
    return 'This checks replacement onboarding behavior. It confirms that an active client without a current onboarding instance can start onboarding, delete the instance, and assign a replacement template, which supports real operational correction scenarios.';
  }

  if (title.includes('creates blockers') && title.includes('allows opening new blockers')) {
    return 'This validates the step blocker workflow inside an active onboarding pipeline. It creates a blocker, closes it with resolution details, verifies closed and active filters, and confirms a new blocker can be opened after the prior issue is resolved.';
  }

  if (title.includes('forbidden backend responses')) {
    return 'This validates role-based access control feedback. A Client Member session reaches an admin-only area and receives a forbidden response through the existing UI error path, confirming that unauthorized access is surfaced clearly.';
  }

  if (title.includes('redirects root to /login')) {
    return 'This smoke test confirms the root route sends anonymous visitors to the login page instead of loading a protected workspace.';
  }

  if (title.includes('blocks protected routes')) {
    return 'This smoke test verifies the local protected gate. Without a stored dev user header, the admin workspace is blocked before protected backend data loads, preventing unauthenticated protected-page usage.';
  }

  return 'This test exercises one frontend user workflow and contributes to the overall operational evidence for the current system increment.';
}

function renderTestTimingDetails(sortedRecords) {
  const rows = sortedRecords
    .map((record, index) => {
      const attempt = finalAttempt(record);
      return `
        <li>
          <strong>#${index + 1} - ${escapeHtml(record.title)}</strong>
          <span>${escapeHtml(record.group)} · ${escapeHtml(record.file)}:${record.line} · ${formatDuration(attempt.durationMs)}</span>
          <p>${escapeHtml(describeTest(record))}</p>
        </li>
      `;
    })
    .join('');

  return `
    <div class="test-analysis">
      <h3>Graph 1 Detailed Interpretation</h3>
      <p>
        The chart is ordered from the slowest workflow on the left to the fastest workflow on the right. This means the x-axis is a ranked test index rather than chronological execution order. The y-axis measures browser execution time in seconds. Large circles near the top indicate workflows that perform more UI navigation, form interaction, backend-backed mutations, validation checks, or state transitions. Smaller/lower circles represent smoke checks or narrower validation flows.
      </p>
      <ol>${rows}</ol>
    </div>
  `;
}

function renderTestTimingPlot(records) {
  const sorted = [...records].sort((left, right) => finalAttempt(right).durationMs - finalAttempt(left).durationMs);
  const maxSeconds = Math.max(...sorted.map((record) => finalAttempt(record).durationMs / 1000), 1);
  const yMax = Math.ceil(maxSeconds * 1.15);
  const points = sorted.map((record, index) => {
    const seconds = finalAttempt(record).durationMs / 1000;
    return {
      x: index + 1,
      y: seconds,
      radius: clamp(7 + seconds * 1.2, 8, 18),
      color: areaColor(record.group),
      label: index < 5 ? truncate(record.title, 18) : '',
      title: `#${index + 1} ${record.title}: ${seconds.toFixed(2)}s`,
    };
  });

  return renderPlot({
    title: 'Slowest User Journeys',
    subtitle: 'workflow ranking',
    xLabel: 'test case order',
    yLabel: 'execution time',
    xMin: 1,
    xMax: sorted.length,
    yMin: 0,
    yMax,
    xTicks: sorted.map((_, index) => index + 1),
    yTicks: axisTicks(0, yMax, 5),
    points,
    xFormatter: (value) => `#${Math.round(value)}`,
    yFormatter: (value) => `${value.toFixed(1)}s`,
    detailsHtml: renderTestTimingDetails(sorted),
    description:
      `This ranks all ${records.length} browser workflows from slowest to fastest. The first few points are the best candidates for optimization because they combine navigation, mutation, validation, and backend-backed UI work.`,
  });
}

function renderWorkflowScatter(groups) {
  const maxDuration = Math.max(...groups.map((group) => group.durationMs / 1000), 1);
  const maxTests = Math.max(...groups.map((group) => group.total), 1);
  const points = groups.map((group) => ({
    x: group.durationMs / 1000,
    y: group.total,
    radius: clamp(9 + group.total * 2.5, 10, 24),
    color: areaColor(group.label),
    label: group.label,
    title: `${group.label}: ${formatDuration(group.durationMs)}, ${group.total} tests`,
  }));

  return renderPlot({
    title: 'Runtime By Product Area',
    subtitle: 'cost map',
    xLabel: 'total time',
    yLabel: 'test count',
    xMin: 0,
    xMax: Math.ceil(maxDuration * 1.2),
    yMin: 0,
    yMax: Math.ceil(maxTests * 1.4),
    xTicks: axisTicks(0, Math.ceil(maxDuration * 1.2), 5),
    yTicks: axisTicks(0, Math.ceil(maxTests * 1.4), 5),
    points,
    xFormatter: (value) => `${value.toFixed(0)}s`,
    yFormatter: (value) => `${value.toFixed(0)}`,
    description:
      'This shows which product areas consume the most suite time. A point far to the right is where regressions will hurt iteration speed first; a point high on the chart has broader behavioral coverage.',
  });
}

function renderRuntimeSummaryPlot(data) {
  const rows = [
    { label: 'median', value: data.p50TestMs / 1000, color: COLORS.green },
    { label: 'average', value: data.averageTestMs / 1000, color: COLORS.cyan },
    { label: 'p95', value: data.p95TestMs / 1000, color: COLORS.yellow },
    { label: 'total', value: data.totalTestMs / 1000, color: COLORS.blue },
    { label: 'wall-clock', value: data.wallClockMs / 1000, color: COLORS.purple },
  ];
  const maxValue = Math.max(...rows.map((row) => row.value), 1);
  const points = rows.map((row, index) => ({
    x: row.value,
    y: rows.length - index,
    radius: index >= 3 ? 16 : 12,
    color: row.color,
    label: row.label,
    title: `${row.label}: ${row.value.toFixed(2)}s`,
  }));

  return renderPlot({
    title: 'Runtime Summary',
    subtitle: 'suite economics',
    xLabel: 'time',
    yLabel: 'metric',
    xMin: 0,
    xMax: Math.ceil(maxValue * 1.15),
    yMin: 0,
    yMax: rows.length + 1,
    xTicks: axisTicks(0, Math.ceil(maxValue * 1.15), 5),
    yTicks: rows.map((_, index) => index + 1),
    points,
    xFormatter: (value) => `${value.toFixed(0)}s`,
    yFormatter: (value) => rows[rows.length - Math.round(value)]?.label || '',
    showLegend: false,
    description:
      'This separates typical workflow cost from full-suite cost. Median and p95 describe user-flow complexity; wall-clock describes how expensive the suite is to run during development.',
  });
}

function renderBucketPlot(records) {
  const buckets = buildDurationBuckets(records);
  const maxCount = Math.max(...buckets.map((bucket) => bucket.count), 1);
  const points = buckets.map((bucket) => ({
    x: bucket.midpoint,
    y: bucket.count,
    radius: clamp(8 + bucket.count * 2.2, 8, 26),
    color: bucket.count > 0 ? COLORS.green : COLORS.slate,
    label: bucket.label,
    title: `${bucket.label}: ${bucket.count} tests`,
  }));

  return renderPlot({
    title: 'Duration Buckets',
    subtitle: 'runtime distribution',
    xLabel: 'time bucket',
    yLabel: 'number of tests',
    xMin: 0,
    xMax: 12,
    yMin: 0,
    yMax: Math.ceil(maxCount * 1.25),
    xTicks: [0, 2, 5, 10, 12],
    yTicks: axisTicks(0, Math.ceil(maxCount * 1.25), 5),
    points,
    xFormatter: (value) => `${value.toFixed(0)}s`,
    yFormatter: (value) => `${value.toFixed(0)}`,
    showLegend: false,
    description:
      'This distribution shows whether the suite is mostly quick checks or a few long journeys. A growing >10s bucket is an optimization backlog signal.',
  });
}

function renderSummaryCell(label, value, detail) {
  return `
    <div class="summary-cell">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(detail)}</small>
    </div>
  `;
}

function renderInsightCard(label, value, detail, tone = 'neutral') {
  return `
    <article class="insight-card ${escapeHtml(tone)}">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
      <p>${escapeHtml(detail)}</p>
    </article>
  `;
}

function renderEvidenceSummary(data, coverageAreas, endpointDurations) {
  const slowest = sortedRecordsByDuration(data.records)[0];
  const slowestAttempt = slowest ? finalAttempt(slowest) : null;
  const slowestArea = coverageAreas[0];
  const endpointFailures = data.endpointChecks.filter((check) => !check.skipped && !check.ok);
  const endpointSlow = data.endpointChecks.filter((check) => check.ok && check.durationMs > ENDPOINT_BUDGET_MS);
  const flakyCount = data.records.filter(isFlaky).length;
  const suiteTone = data.failed > 0 ? 'fail' : data.skipped > 0 || flakyCount > 0 ? 'warn' : 'pass';
  const scopeText = data.expectedCount && data.total < data.expectedCount
    ? `Partial run: ${data.total}/${data.expectedCount} collected tests.`
    : `Full collected suite: ${data.total} tests across ${coverageAreas.length} workflow areas.`;
  const endpointTone = endpointFailures.length > 0 ? 'fail' : endpointSlow.length > 0 ? 'warn' : 'pass';
  const endpointDetail = endpointFailures.length > 0
    ? `${endpointFailures.length} endpoint smoke check(s) failed.`
    : endpointSlow.length > 0
      ? `${endpointSlow.length} endpoint smoke check(s) exceeded ${formatDuration(ENDPOINT_BUDGET_MS)}.`
      : `${endpointDurations.length} endpoint smoke check(s) were reachable within target.`;

  return `
    <section class="insight-grid" aria-label="Meaningful run interpretation">
      ${renderInsightCard(
        'Release Evidence',
        `${data.passed}/${data.total} passed`,
        `${scopeText} This is primarily regression evidence for user workflows, not a load test.`,
        suiteTone,
      )}
      ${renderInsightCard(
        'Slowest Workflow',
        slowestAttempt ? formatDuration(slowestAttempt.durationMs) : 'n/a',
        slowest ? `${truncate(slowest.title, 96)} (${fileLabel(slowest.file)})` : 'No completed workflow timings were captured.',
        slowestAttempt && slowestAttempt.durationMs > SLOW_WORKFLOW_MS ? 'warn' : 'neutral',
      )}
      ${renderInsightCard(
        'Cost Center',
        slowestArea ? slowestArea.meta.title : 'n/a',
        slowestArea ? `${slowestArea.total} test(s), ${formatDuration(slowestArea.durationMs)} total browser time.` : 'No workflow groups were captured.',
        slowestArea && slowestArea.failed > 0 ? 'fail' : 'neutral',
      )}
      ${renderInsightCard(
        'Endpoint Signal',
        endpointFailures.length > 0 ? 'Failing' : endpointSlow.length > 0 ? 'Watch' : 'Healthy',
        endpointDetail,
        endpointTone,
      )}
    </section>
  `;
}

function renderCoverageMatrix(coverageAreas) {
  const rows = coverageAreas
    .map((area) => `
      <tr class="${statusClassForArea(area)}">
        <td>
          <strong>${escapeHtml(area.meta.title)}</strong>
          <small>${escapeHtml(area.meta.question)}</small>
        </td>
        <td><span class="status-pill ${statusClassForArea(area)}">${escapeHtml(statusLabelForArea(area))}</span></td>
        <td>${area.passed}/${area.total}</td>
        <td>${formatDuration(area.p95Ms)}</td>
        <td>${formatDuration(area.durationMs)}</td>
        <td>${escapeHtml(truncate(area.slowestTitle || '-', 72))}</td>
      </tr>
    `)
    .join('');

  return `
    <section class="evidence-panel">
      <div class="panel-head">
        <div>
          <span>coverage map</span>
          <h2>What The Suite Actually Proves</h2>
        </div>
        <p>Grouped by product risk, not by chart shape.</p>
      </div>
      <table class="evidence-table">
        <thead>
          <tr>
            <th>Area</th>
            <th>Signal</th>
            <th>Pass</th>
            <th>P95</th>
            <th>Total</th>
            <th>Slowest covered behavior</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </section>
  `;
}

function renderEndpointEvidence(endpointChecks) {
  const rows = endpointChecks
    .map((check) => {
      const statusClass = endpointStatusClass(check);
      const statusText = check.skipped
        ? 'Skipped'
        : check.ok
          ? check.durationMs <= ENDPOINT_BUDGET_MS ? 'Within target' : 'Slow'
          : 'Failed';
      const latencyWidth = check.skipped ? 0 : clamp((check.durationMs / ENDPOINT_BUDGET_MS) * 100, 2, 100);

      return `
        <tr class="${statusClass}">
          <td>
            <strong>${escapeHtml(check.label)}</strong>
            <small>${escapeHtml(truncate(check.url || check.fallbackUrl || '-', 96))}</small>
          </td>
          <td><span class="status-pill ${statusClass}">${escapeHtml(statusText)}</span></td>
          <td>
            <strong>${check.skipped ? '-' : formatDuration(check.durationMs)}</strong>
            <span class="latency-meter"><span style="width: ${latencyWidth}%"></span></span>
          </td>
          <td>${formatDuration(ENDPOINT_BUDGET_MS)}</td>
          <td>${escapeHtml(endpointSignal(check))}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <section class="evidence-panel">
      <div class="panel-head">
        <div>
          <span>endpoint smoke</span>
          <h2>API Checks With A Real Interpretation</h2>
        </div>
        <p>One request per endpoint, target ${formatDuration(ENDPOINT_BUDGET_MS)}.</p>
      </div>
      <table class="evidence-table">
        <thead>
          <tr>
            <th>Endpoint</th>
            <th>Signal</th>
            <th>Latency</th>
            <th>Target</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="method-note">
        Treat this as reachability and regression evidence for API-backed screens. For real backend capacity, use the backend benchmark reports in <code>tmp/test-reports</code>.
      </p>
    </section>
  `;
}

function renderMethodology(data) {
  return `
    <section class="method-panel">
      <h2>How To Read This Report</h2>
      <div class="method-grid">
        <p><strong>Strong evidence:</strong> browser workflows passed, role boundaries held, and critical onboarding paths completed under normal test data.</p>
        <p><strong>Useful trend signal:</strong> slowest workflows, p95 browser time, and total runtime by product area show where future regressions are likely to appear.</p>
        <p><strong>Weak evidence:</strong> endpoint timings are single-request smoke samples. They are not concurrency, capacity, or production latency benchmarks.</p>
        <p><strong>Run context:</strong> generated ${escapeHtml(data.generatedAt)} against ${escapeHtml(data.baseURL)} with ${escapeHtml(data.workers)} Playwright worker(s).</p>
      </div>
    </section>
  `;
}

function renderHtml(data) {
  const endpointDurations = data.endpointChecks
    .filter((check) => check.ok && !check.skipped)
    .map((check) => check.durationMs);
  const endpointP95 = percentile(endpointDurations, 95);
  const endpointBudgetPass = endpointDurations.filter((duration) => duration <= ENDPOINT_BUDGET_MS).length;
  const coverageAreas = buildCoverageAreas(data.records);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Frontend Performance Report</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #101122;
      --panel: #151629;
      --panel-2: #181a31;
      --ink: #f3f4f8;
      --muted: #a4adc4;
      --line: #383b56;
      --grid: #2b2e46;
      --accent: #4bd79d;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      line-height: 1.35;
    }

    main {
      width: min(1280px, calc(100% - 28px));
      margin: 0 auto;
      padding: 18px 0 42px;
    }

    header {
      padding: 6px 0 12px;
    }

    h1,
    h2,
    p {
      margin: 0;
      letter-spacing: 0;
    }

    h1 {
      font-size: 22px;
      line-height: 1.1;
    }

    h2 {
      font-size: 22px;
      line-height: 1.1;
    }

    .status-dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 99px;
      background: var(--accent);
      margin-right: 8px;
      vertical-align: 2px;
    }

    .status-dot.fail {
      background: #f87171;
    }

    .subtitle {
      color: var(--muted);
      font-size: 12px;
      margin-top: 4px;
    }

    .summary-grid {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 4px;
      margin: 8px 0 12px;
    }

    .summary-cell {
      min-height: 55px;
      background: var(--panel);
      border: 1px solid #20233b;
      padding: 8px 10px;
    }

    .summary-cell span,
    .summary-cell small,
    .plot-head span,
    .plot-head p,
    .description {
      color: var(--muted);
      font-size: 11px;
    }

    .summary-cell strong {
      display: block;
      margin-top: 5px;
      font-size: 14px;
    }

    .summary-cell small {
      display: block;
      margin-top: 2px;
    }

    .insight-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      margin: 10px 0 14px;
    }

    .insight-card {
      min-height: 120px;
      background: var(--panel);
      border: 1px solid #20233b;
      padding: 12px;
    }

    .insight-card.pass {
      border-color: rgba(75, 215, 157, 0.55);
    }

    .insight-card.warn {
      border-color: rgba(247, 209, 84, 0.62);
    }

    .insight-card.fail {
      border-color: rgba(248, 113, 113, 0.65);
    }

    .insight-card span,
    .panel-head span {
      color: var(--accent);
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
    }

    .insight-card strong {
      display: block;
      margin-top: 8px;
      font-size: 18px;
      line-height: 1.1;
    }

    .insight-card p {
      color: var(--muted);
      font-size: 12px;
      margin-top: 8px;
    }

    .evidence-panel,
    .method-panel {
      background: var(--panel);
      border: 1px solid #20233b;
      margin-top: 14px;
      padding: 14px 16px 16px;
    }

    .panel-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 10px;
    }

    .panel-head p,
    .method-note {
      color: var(--muted);
      font-size: 12px;
    }

    .evidence-table {
      width: 100%;
      border-collapse: collapse;
    }

    .evidence-table th,
    .evidence-table td {
      border-top: 1px solid #252840;
      padding: 9px 10px;
      text-align: left;
      vertical-align: top;
      font-size: 12px;
    }

    .evidence-table th {
      color: var(--muted);
      font-size: 11px;
      text-transform: uppercase;
    }

    .evidence-table strong {
      display: block;
      font-size: 13px;
    }

    .evidence-table small {
      display: block;
      color: var(--muted);
      margin-top: 3px;
    }

    .status-pill {
      display: inline-block;
      border-radius: 99px;
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 800;
      white-space: nowrap;
    }

    .status-pill.pass {
      background: rgba(75, 215, 157, 0.12);
      color: #9af0c5;
    }

    .status-pill.warn {
      background: rgba(247, 209, 84, 0.13);
      color: #f7d154;
    }

    .status-pill.fail {
      background: rgba(248, 113, 113, 0.13);
      color: #fca5a5;
    }

    .latency-meter {
      display: block;
      width: min(220px, 100%);
      height: 7px;
      margin-top: 6px;
      background: #222841;
      border-radius: 99px;
      overflow: hidden;
    }

    .latency-meter span {
      display: block;
      height: 100%;
      background: var(--accent);
      border-radius: inherit;
    }

    .method-note {
      border-top: 1px solid #252840;
      margin-top: 10px;
      padding-top: 10px;
    }

    .method-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px 18px;
      margin-top: 10px;
    }

    .method-grid p {
      color: var(--muted);
      font-size: 13px;
    }

    code {
      color: var(--ink);
    }

    .plot-card {
      background: var(--panel);
      border: 1px solid #20233b;
      margin-top: 14px;
      padding: 14px 16px 16px;
    }

    .plot-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 4px;
    }

    .plot-head span {
      color: var(--accent);
      font-weight: 800;
      text-transform: uppercase;
    }

    svg {
      display: block;
      width: 100%;
      height: auto;
    }

    .plot-bg {
      fill: transparent;
    }

    .grid {
      stroke: var(--grid);
      stroke-width: 1;
    }

    .axis {
      stroke: var(--line);
      stroke-width: 1.4;
    }

    .axis-label {
      fill: var(--muted);
      font-size: 13px;
    }

    .axis-title {
      fill: var(--muted);
      font-size: 14px;
      font-weight: 700;
    }

    .point-label {
      fill: var(--ink);
      font-size: 13px;
      font-weight: 700;
    }

    .description {
      border-top: 1px solid #252840;
      margin-top: 8px;
      padding-top: 10px;
      font-size: 13px;
    }

    .test-analysis {
      border-top: 1px solid #252840;
      margin-top: 12px;
      padding-top: 12px;
    }

    .test-analysis h3 {
      margin: 0 0 8px;
      font-size: 16px;
      letter-spacing: 0;
    }

    .test-analysis > p {
      color: var(--muted);
      font-size: 13px;
      margin: 0 0 10px;
      max-width: 1080px;
    }

    .test-analysis ol {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px 16px;
      margin: 0;
      padding-left: 20px;
    }

    .test-analysis li {
      padding: 0 0 9px;
      border-bottom: 1px solid #252840;
    }

    .test-analysis li strong {
      display: block;
      font-size: 13px;
      line-height: 1.25;
    }

    .test-analysis li span {
      display: block;
      color: var(--muted);
      font-size: 11px;
      margin-top: 3px;
    }

    .test-analysis li p {
      color: var(--muted);
      font-size: 12px;
      margin-top: 5px;
    }

    @media (max-width: 840px) {
      .summary-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .insight-grid,
      .method-grid {
        grid-template-columns: 1fr;
      }

      .panel-head {
        display: block;
      }

      .test-analysis ol {
        grid-template-columns: 1fr;
      }
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1><span class="status-dot ${data.failed > 0 ? 'fail' : 'pass'}"></span>Frontend Performance Report</h1>
      <p class="subtitle">Evidence report generated from the current ${data.total}-test frontend suite at ${escapeHtml(data.generatedAt)}.</p>
    </header>

    <section class="summary-grid" aria-label="Run summary">
      ${renderSummaryCell('Status', data.status, 'suite result')}
      ${renderSummaryCell('Tests', `${data.passed}/${data.total}`, 'passed / total')}
      ${renderSummaryCell('Median', formatDuration(data.p50TestMs), 'typical test')}
      ${renderSummaryCell('P95', formatDuration(data.p95TestMs), 'long-tail test')}
      ${renderSummaryCell('Endpoint p95', endpointDurations.length ? formatDuration(endpointP95) : 'n/a', 'API sample')}
      ${renderSummaryCell('2s KPI', endpointDurations.length ? `${endpointBudgetPass}/${endpointDurations.length}` : 'n/a', 'endpoints under target')}
    </section>

    ${renderEvidenceSummary(data, coverageAreas, endpointDurations)}
    ${renderCoverageMatrix(coverageAreas)}
    ${renderTestTimingPlot(data.records)}
    ${renderWorkflowScatter(data.groups)}
    ${renderRuntimeSummaryPlot(data)}
    ${renderBucketPlot(data.records)}
    ${renderEndpointEvidence(data.endpointChecks)}
    ${renderMethodology(data)}
  </main>
</body>
</html>
`;
}

class PerformanceHtmlReporter {
  constructor(options = {}) {
    this.outputFile = options.outputFile || process.env.PERFORMANCE_REPORT_PATH || DEFAULT_OUTPUT_FILE;
    this.expectedCount = positiveNumber(options.expectedTestCount || process.env.PERF_EXPECTED_TEST_COUNT);
    this.recordsById = new Map();
    this.config = null;
    this.startedAtMs = 0;
    this.endpointChecksPromise = null;
  }

  onBegin(config, suite) {
    this.config = config;
    this.startedAtMs = performance.now();
    this.expectedCount = positiveNumber(process.env.PERF_EXPECTED_TEST_COUNT) || this.expectedCount || suite.allTests().length;
    this.endpointChecksPromise = this.collectEndpointChecks(getBaseURL(config));
  }

  onTestEnd(test, result) {
    const titlePath = test.titlePath().filter(Boolean);
    const file = toRelativePath(test.location.file);
    const group = titlePath.length > 1 ? titlePath[titlePath.length - 2] : fileLabel(file);
    const id = test.id || `${file}:${test.location.line}:${test.title}`;

    if (!this.recordsById.has(id)) {
      this.recordsById.set(id, {
        id,
        file,
        line: test.location.line,
        title: test.title,
        group,
        attempts: [],
      });
    }

    this.recordsById.get(id).attempts.push({
      status: result.status,
      durationMs: result.duration,
      retry: result.retry,
    });
  }

  async onEnd(result) {
    if (this.recordsById.size === 0) {
      process.stdout.write('\nPerformance report not updated because no tests were executed.\n');
      return;
    }

    const baseURL = getBaseURL(this.config || { projects: [] });
    const endpointChecks = await (this.endpointChecksPromise || this.collectEndpointChecks(baseURL));
    const records = [...this.recordsById.values()];
    const finalAttempts = records.map(finalAttempt).filter(Boolean);
    const durations = finalAttempts.map((attempt) => attempt.durationMs);
    const passed = finalAttempts.filter((attempt) => attempt.status === 'passed').length;
    const failed = finalAttempts.filter((attempt) => !['passed', 'skipped'].includes(attempt.status)).length;
    const skipped = finalAttempts.filter((attempt) => attempt.status === 'skipped').length;
    const total = records.length;

    const data = {
      generatedAt: new Date().toLocaleString(),
      status: result.status,
      baseURL,
      workers: String(this.config?.workers ?? 'default'),
      expectedCount: this.expectedCount,
      total,
      passed,
      failed,
      skipped,
      passRate: total === 0 ? 0 : (passed / total) * 100,
      wallClockMs: performance.now() - this.startedAtMs,
      totalTestMs: durations.reduce((sum, value) => sum + value, 0),
      averageTestMs: average(durations),
      p50TestMs: percentile(durations, 50),
      p95TestMs: percentile(durations, 95),
      endpointChecks,
      groups: summarizeByFile(records),
      records,
    };

    this.writeReport(data);
  }

  async collectEndpointChecks(baseURL) {
    try {
      const adminAuth = await resolveAdminAuth(baseURL);
      const results = [];

      for (const check of buildEndpointChecks(baseURL)) {
        results.push(await timedFetch(check, adminAuth));
      }

      return results;
    } catch (error) {
      return [
        {
          label: 'Endpoint collection',
          ok: false,
          status: 'error',
          durationMs: 0,
          sizeBytes: 0,
          error: error instanceof Error ? error.message : String(error),
        },
      ];
    }
  }

  writeReport(data) {
    const outputPath = path.resolve(process.cwd(), this.outputFile);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, renderHtml(data), 'utf8');
    process.stdout.write(`\nPerformance report written to ${path.relative(process.cwd(), outputPath)}\n`);
  }
}

module.exports = PerformanceHtmlReporter;
