// Settings → Data & backup → Home Screen widget (web app only). The token the Scriptable widget
// (contrib/scriptable/flextrack-heatmap.js) reads GET /api/widget/heatmap with: made here, shown
// once, and revocable. The server keeps only a hash of it and lets it read that one route (see
// the widget token block in api/server.js), so the only moment the script can be copied with the
// token in it is right after "Create token".
import { useEffect, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { dateLocale } from '../lib/i18n-core.js'
import { api } from '../lib/api.js'
import { copyText } from '../lib/clipboard.js'
import { widgetScript, widgetServer } from '../lib/widget-script.js'
import { Section, Row, Button } from './ui.jsx'

const toast = m => useUI.getState().toast(m)
const when = iso => {
  try { return new Date(iso).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) } catch { return '' }
}

export default function WidgetTokenCard() {
  // { token: { created, lastUsed } | null }, or undefined until the server answers.
  const [status, setStatus] = useState()
  // The new token, held only for this visit to the page.
  const [fresh, setFresh] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    api('/api/account/widget-token').then(r => { if (live) setStatus(r) }).catch(() => { if (live) setStatus(null) })
    return () => { live = false }
  }, [])

  // A server from before the widget token has no such route: no card then.
  if (status === null) return null

  const create = async () => {
    setBusy(true); setError('')
    try {
      const r = await api('/api/account/widget-token', { method: 'POST' })
      setFresh(r.token)
      setStatus({ token: { created: r.created, lastUsed: null } })
    } catch (e) { setError(e?.message || String(e)) }
    finally { setBusy(false) }
  }
  const revoke = async () => {
    setBusy(true); setError('')
    try {
      await api('/api/account/widget-token', { method: 'DELETE' })
      setFresh(null)
      setStatus({ token: null })
      toast(t('Widget token revoked'))
    } catch (e) { setError(e?.message || String(e)) }
    finally { setBusy(false) }
  }
  const copy = async () => {
    if (fresh && await copyText(widgetScript(widgetServer(), fresh))) toast(t('Widget script copied'))
  }

  const info = status?.token
  const meta = info && [t('Added {0}', when(info.created)), info.lastUsed ? t('Last used {0}', when(info.lastUsed)) : t('Not used yet')].join(' · ')

  return <Section title={t('Home Screen widget')} footer={t('Your training heatmap on the iPhone Home Screen, through the free Scriptable app.')}>
    <Row icon="key" iconTint="var(--orange)" title={t('Widget token')} subtitle={meta || undefined}>
      <span style={{ display: 'flex', gap: 6 }}>
        <Button variant="tinted" size="sm" disabled={busy || status === undefined} onClick={create}>{t('Create token')}</Button>
        {info && <Button variant="danger" size="sm" disabled={busy} onClick={revoke}>{t('Revoke')}</Button>}
      </span>
    </Row>
    {fresh && <Row icon="share" iconTint="var(--blue)" title={t('Copy widget script')}
      subtitle={t('The script holds your server and this token. Copy it now: the token is shown only once.')}>
      <Button variant="primary" size="sm" onClick={copy}>{t('Copy widget script')}</Button>
    </Row>}
    {fresh && <p className="sect-f" style={{ margin: '8px 16px', userSelect: 'all', overflowWrap: 'anywhere', fontFamily: 'ui-monospace, Menlo, monospace' }}>{fresh}</p>}
    {info && !fresh && <p className="sect-f" style={{ margin: '8px 16px' }}>{t('To copy the script again, create a new token. The old one stops working.')}</p>}
    {error && <p className="sect-f" style={{ margin: '8px 16px', color: 'var(--red)' }}>{error}</p>}
  </Section>
}
