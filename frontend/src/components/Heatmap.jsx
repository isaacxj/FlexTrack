import { useEffect, useRef, useState } from 'react'
import { fmtVol, todayISO, MONTHS, weekStartOf, weekDayOffset } from '../lib/format.js'
import { sessionVolume } from '../lib/history.js'
import { normalizeMetric, dayTotals, shadeThresholds, shadeLevel, heatmapWeeks } from '../lib/heatmap-data.js'
import { t, tn } from '../lib/i18n.js'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { Segmented } from './ui.jsx'
import { dayNoteOf, dayNoteLine } from '../lib/day-notes.js'

// GitHub-style activity heatmap, shaded by the selected time or volume metric per day. The totals
// and shades come from lib/heatmap-data.js, which the Home Screen widget endpoint mirrors.
export default function Heatmap({ S, onDay, metric: selectedMetric, onMetricChange }) {
  const wrapRef = useRef(null)
  const [localMetric, setLocalMetric] = useState(() => normalizeMetric(selectedMetric ?? S?.heatmapMetric))
  useEffect(() => { if (wrapRef.current) wrapRef.current.scrollLeft = wrapRef.current.scrollWidth }, [])

  const metric = normalizeMetric(selectedMetric ?? localMetric)
  const changeMetric = value => {
    const next = normalizeMetric(value)
    if (selectedMetric == null) setLocalMetric(next)
    onMetricChange?.(next)
  }

  // Recounted from the sets (sessionVolume), so units, per-side and the warm-up switch apply.
  const agg = dayTotals(S.workouts, w => sessionVolume(w, S))
  const thresholds = shadeThresholds(agg, metric)
  const today = todayISO()
  const ws = weekStartOf(S)

  const dayLabels = Array(7).fill(null)
  dayLabels[weekDayOffset(1, ws)] = 'Mon'
  dayLabels[weekDayOffset(3, ws)] = 'Wed'
  dayLabels[weekDayOffset(5, ws)] = 'Fri'

  const months = [], cols = []
  let lastMonth = -1
  heatmapWeeks(today, ws, 52).forEach((col, wk) => {
    const colStart = new Date(col.start + 'T12:00:00')
    const mo = colStart.getMonth()
    const showM = mo !== lastMonth && colStart.getDate() <= 7 && wk < 51
    months.push(<span key={wk}>{showM ? t(MONTHS[mo]) : ''}</span>)
    if (colStart.getDate() <= 7) lastMonth = mo
    const cells = col.days.map((key, d) => {
      const a = agg[key]
      // A day off with a note (#261): outlined, its note in the tooltip, and tappable like a
      // trained day so the note can be read (and changed) on a phone too.
      const note = !a && dayNoteOf(S, key)
      const cls = 'hm-c l' + shadeLevel(a, metric, thresholds) + (note ? ' noted' : '') + (key === today ? ' today' : '') + (key > today ? ' future' : '')
      return <div key={d} className={cls}
        title={key + (a ? ` · ${tn('{0} workout', '{0} workouts', a.n)} · ${t('{0} min', a.min)} · ${fmtVol(a.vol, S.unit)}` : note ? ` · ${dayNoteLine(note, t)}` : '')}
        {...tappable(a || note ? () => onDay?.(key) : undefined)} />
    })
    cols.push(<div key={wk} className="hm-col">{cells}</div>)
  })

  return <>
    <Segmented value={metric} onChange={changeMetric}
      options={[{ value: 'time', label: t('Time') }, { value: 'vol', label: t('Volume') }]} />
    <div className="hm-wrap" ref={wrapRef}>
      <div className="hm-months" style={{ marginInlineStart: 30 }}>{months}</div>
      <div className="hm-body">
        <div className="hm-days">{dayLabels.map((lbl, i) => <span key={i}>{lbl ? t(lbl) : ''}</span>)}</div>
        <div className="hm-grid">{cols}</div>
      </div>
    </div>
    <div className="hm-legend">{t(metric === 'vol' ? 'Less volume' : 'Less time')} <div className="hm-c l0" /><div className="hm-c l1" /><div className="hm-c l2" /><div className="hm-c l3" /><div className="hm-c l4" /> {t(metric === 'vol' ? 'More volume' : 'More time')}</div>
  </>
}
