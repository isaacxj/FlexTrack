// The Scriptable Home Screen widget (contrib/scriptable/flextrack-heatmap.js), with this server's
// address and a widget token filled in, for Settings → Data & backup → Home Screen widget to copy.
// The script itself lives in contrib/ so it can be read and installed by hand too; the build reads
// it from there as text.
import SOURCE from '../../../contrib/scriptable/flextrack-heatmap.js?raw'
import { appBase } from './app-base.js'

/** Where the widget reaches this copy of the app: the origin and any subpath, no trailing slash. */
export function widgetServer(loc = typeof location !== 'undefined' ? location : null) {
  if (!loc) return ''
  return (loc.origin + appBase(loc)).replace(/\/+$/, '')
}

/** The script with SERVER and TOKEN set. Throws if the source no longer has those two lines. */
export function widgetScript(server, token, source = SOURCE) {
  const SERVER_LINE = /^const SERVER = '[^'\n]*'$/m
  const TOKEN_LINE = /^const TOKEN = '[^'\n]*'$/m
  if (!SERVER_LINE.test(source) || !TOKEN_LINE.test(source)) throw new Error('The widget script has no SERVER or TOKEN line to fill in')
  return source
    .replace(SERVER_LINE, () => `const SERVER = ${JSON.stringify(String(server))}`)
    .replace(TOKEN_LINE, () => `const TOKEN = ${JSON.stringify(String(token))}`)
}
