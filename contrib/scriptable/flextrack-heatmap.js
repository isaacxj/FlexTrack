// FlexTrack heatmap: a Home Screen widget for iPhone, made with the free Scriptable app.
//
// It shows the training heatmap from FlexTrack's Stats screen, in the app's colours: small
// (about 8 weeks and your week streak), medium (about 18 weeks, the streak and this week's
// workouts against your plan) or large (about 26 weeks with months, and today's plan). Tapping
// it opens FlexTrack. It reads one read-only endpoint with a token that can do nothing else.
//
// Setup:
//   1. Install Scriptable from the App Store (free).
//   2. In FlexTrack in a browser: Settings, Data & backup, Home Screen widget. Tap
//      "Create token", then "Copy widget script". The copy has your server and token filled in.
//   3. In Scriptable, tap +, paste, and name the script "FlexTrack".
//   4. On the Home Screen, long-press, tap Edit, Add Widget, Scriptable, pick a size, add it.
//      Long-press the new widget, Edit Widget, and set Script to "FlexTrack".
//   5. The phone needs Tailscale on to reach the server. Without it the widget keeps showing the
//      last heatmap it got, marked "offline".
//
// To stop it, tap Revoke in the same Settings card: the token stops working at once.
// Plain JavaScript for Scriptable, no dependencies. Run it inside Scriptable for a preview.

const SERVER = 'https://your-server.example.ts.net:8443'
const TOKEN = 'paste-your-widget-token-here'

const REFRESH_MINUTES = 30
const CACHE_FILE = 'flextrack-heatmap.json'
// The app's dark theme (frontend/src/index.css): the card, the empty cell, the text.
const CARD = '#1c1c1e'
const EMPTY = '#2c2c2e'
const TEXT = '#ffffff'
const MUTED = '#8e8e93'
const FALLBACK_ACCENT = '#ff9f0a'
// The app's shades: the accent mixed into the empty cell at these strengths (index.css .hm-c).
const SHADE_MIX = [0, 0.30, 0.55, 0.78, 1]
// Weeks shown by each widget size.
const WEEKS = { small: 8, medium: 18, large: 26 }

const pad = n => String(n).padStart(2, '0')
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dayMs = 86400000
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / dayMs)

function mix(hex, toHex, t) {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
  const a = rgb(hex), b = rgb(toHex)
  return '#' + a.map((v, i) => Math.round(v * t + b[i] * (1 - t)).toString(16).padStart(2, '0')).join('')
}

// --- data: the server, else the last good answer kept on the phone ---
function cachePath() {
  const fm = FileManager.local()
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILE)
}

function readCache() {
  try {
    const fm = FileManager.local()
    const p = cachePath()
    return fm.fileExists(p) ? JSON.parse(fm.readString(p)) : null
  } catch (e) { return null }
}

async function load() {
  const today = isoOf(new Date())
  try {
    const req = new Request(`${SERVER.replace(/\/+$/, '')}/api/widget/heatmap?today=${today}`)
    req.headers = { Authorization: `Bearer ${TOKEN}` }
    req.timeoutInterval = 10
    const data = await req.loadJSON()
    const status = req.response && req.response.statusCode
    if (status === 401) return { error: 'token', cached: readCache() }
    if (status !== 200 || !data || !Array.isArray(data.levels)) throw new Error('HTTP ' + status)
    const saved = { data, at: Date.now() }
    try { FileManager.local().writeString(cachePath(), JSON.stringify(saved)) } catch (e) { /* the next refresh writes it */ }
    return { ...saved, offline: false }
  } catch (e) {
    const cached = readCache()
    return cached ? { ...cached, offline: true } : { error: 'offline' }
  }
}

// --- drawing ---
// The last `weeks` columns of the heatmap as an image: rounded squares, today outlined, the days
// still to come faint, month names above when `months` is on.
function drawGrid(data, weeks, maxW, maxH, months) {
  const accent = /^#[0-9a-f]{6}$/i.test(data.accent || '') ? data.accent : FALLBACK_ACCENT
  const shades = SHADE_MIX.map(t => (t ? mix(accent, EMPTY, t) : EMPTY))
  const allCols = Math.floor(data.levels.length / 7)
  const cols = Math.min(weeks, allCols)
  const first = allCols - cols
  const labelH = months ? 14 : 0
  const gap = 3
  const cell = Math.max(4, Math.floor(Math.min((maxW - (cols - 1) * gap) / cols, (maxH - labelH - 6 * gap) / 7)))
  const w = cols * cell + (cols - 1) * gap
  const h = labelH + 7 * cell + 6 * gap
  const ctx = new DrawContext()
  ctx.size = new Size(w, h)
  ctx.opaque = false
  ctx.respectScreenScale = true
  const todayIdx = daysBetween(data.from, data.today)
  const radius = Math.max(2, cell * 0.27)
  let lastMonth = -1
  for (let c = 0; c < cols; c++) {
    const col = first + c
    const x = c * (cell + gap)
    if (months) {
      const start = new Date(Date.parse(data.from + 'T12:00:00') + col * 7 * dayMs)
      if (start.getMonth() !== lastMonth && start.getDate() <= 7 && c <= cols - 2) {
        ctx.setFont(Font.systemFont(9))
        ctx.setTextColor(new Color(MUTED))
        ctx.drawTextInRect(start.toLocaleDateString(undefined, { month: 'short' }), new Rect(x, 0, 40, labelH))
      }
      if (start.getDate() <= 7) lastMonth = start.getMonth()
    }
    for (let r = 0; r < 7; r++) {
      const i = col * 7 + r
      const level = Math.max(0, Math.min(4, data.levels[i] | 0))
      const rect = new Rect(x, labelH + r * (cell + gap), cell, cell)
      const path = new Path()
      path.addRoundedRect(rect, radius, radius)
      ctx.addPath(path)
      ctx.setFillColor(new Color(shades[level], i > todayIdx ? 0.3 : 1))
      ctx.fillPath()
      if (i === todayIdx) {
        const ring = new Path()
        ring.addRoundedRect(new Rect(rect.x + 0.75, rect.y + 0.75, cell - 1.5, cell - 1.5), radius, radius)
        ctx.addPath(ring)
        ctx.setStrokeColor(new Color(accent))
        ctx.setLineWidth(1.5)
        ctx.strokePath()
      }
    }
  }
  return { image: ctx.getImage(), size: new Size(w, h) }
}

function addText(stack, text, size, color, bold) {
  const t = stack.addText(text)
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size)
  t.textColor = new Color(color)
  t.lineLimit = 1
  t.minimumScaleFactor = 0.6
  return t
}

function header(w, data, result, family) {
  const row = w.addStack()
  row.layoutHorizontally()
  row.centerAlignContent()
  const accent = data.accent || FALLBACK_ACCENT
  addText(row, String(data.streak || 0), family === 'small' ? 26 : 22, accent, true)
  row.addSpacer(4)
  addText(row, family === 'small' ? 'wk streak' : 'week streak', 12, MUTED, false)
  row.addSpacer()
  if (family !== 'small' && data.week && data.week.planned) {
    addText(row, `${data.week.done}/${data.week.planned}`, 15, TEXT, true)
    row.addSpacer(4)
    addText(row, 'this week', 12, MUTED, false)
  } else if (family !== 'small' && data.week) {
    addText(row, `${data.week.done}`, 15, TEXT, true)
    row.addSpacer(4)
    addText(row, 'this week', 12, MUTED, false)
  }
}

// A quiet footer when the heatmap is the cached copy, with the time it was last fetched.
function offlineMark(w, result) {
  const at = new Date(result.at)
  const row = w.addStack()
  row.addSpacer()
  addText(row, `Offline, updated ${pad(at.getHours())}:${pad(at.getMinutes())}`, 9, MUTED, false)
  row.addSpacer()
}

function message(w, title, line) {
  addText(w, 'FlexTrack', 13, FALLBACK_ACCENT, true)
  w.addSpacer(6)
  addText(w, title, 14, TEXT, true).lineLimit = 2
  w.addSpacer(4)
  addText(w, line, 11, MUTED, false).lineLimit = 4
}

async function build() {
  const family = config.widgetFamily || 'medium'
  const size = family === 'small' ? 'small' : family === 'large' || family === 'extraLarge' ? 'large' : 'medium'
  const w = new ListWidget()
  w.backgroundColor = new Color(CARD)
  w.setPadding(12, 12, 12, 12)
  w.url = SERVER
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60000)

  const result = await load()
  if (result.error === 'token') {
    message(w, 'Widget token turned off', 'Make a new one in FlexTrack: Settings, Data & backup, Home Screen widget, then copy the script again.')
    return w
  }
  if (result.error) {
    message(w, 'Can’t reach FlexTrack', 'Turn on Tailscale. The heatmap shows up after the first successful refresh.')
    return w
  }
  const data = result.data
  header(w, data, result, size)
  w.addSpacer()
  const box = { small: [134, 96], medium: [314, 100], large: [314, 150] }[size]
  // Leave room for the offline footer.
  const grid = drawGrid(data, WEEKS[size], box[0], box[1] - (result.offline ? 12 : 0), size === 'large')
  const row = w.addStack()
  row.addSpacer()
  const img = row.addImage(grid.image)
  img.imageSize = grid.size
  row.addSpacer()
  if (size === 'large') {
    w.addSpacer(16)
    const plan = w.addStack()
    plan.layoutVertically()
    addText(plan, 'Today', 12, MUTED, false)
    addText(plan, data.plan || 'Rest day', 17, TEXT, true)
  }
  w.addSpacer()
  if (result.offline) offlineMark(w, result)
  return w
}

const widget = await build()
if (config.runsInWidget) Script.setWidget(widget)
else await widget.presentMedium()
Script.complete()
