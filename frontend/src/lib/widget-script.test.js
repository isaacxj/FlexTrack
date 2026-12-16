import { describe, expect, it } from 'vitest'
import { widgetScript, widgetServer } from './widget-script.js'
import SOURCE from '../../../contrib/scriptable/flextrack-heatmap.js?raw'

describe('widget script', () => {
  it('fills in the server and the token, and changes nothing else', () => {
    const out = widgetScript('https://stx-server.tail1.ts.net:8443', 'ftw_abc-DEF_123')
    expect(out).toContain('const SERVER = "https://stx-server.tail1.ts.net:8443"')
    expect(out).toContain('const TOKEN = "ftw_abc-DEF_123"')
    expect(out).not.toContain('your-server.example')
    expect(out).not.toContain('paste-your-widget-token-here')
    const lines = s => s.split('\n').filter(l => !/^const (SERVER|TOKEN) = /.test(l))
    expect(lines(out)).toEqual(lines(SOURCE))
  })

  it('writes the values as JavaScript strings, so a quote cannot end them early', () => {
    const out = widgetScript("https://x.example/a'b", 'tok"en')
    expect(out).toContain('const SERVER = "https://x.example/a\'b"')
    expect(out).toContain('const TOKEN = "tok\\"en"')
  })

  it('says so when the script lost the lines it fills in', () => {
    expect(() => widgetScript('https://x', 'y', '// nothing here')).toThrow(/SERVER or TOKEN/)
  })

  it('reaches the app where it is served, subpath included', () => {
    expect(widgetServer({ origin: 'https://stx-server.tail1.ts.net:8443', pathname: '/' })).toBe('https://stx-server.tail1.ts.net:8443')
    expect(widgetServer({ origin: 'https://gym.example', pathname: '/myGym/index.html' })).toBe('https://gym.example/myGym')
    expect(widgetServer(null)).toBe('')
  })

  it('is plain JavaScript for Scriptable: no imports, the setup steps on top, no em dashes', () => {
    expect(SOURCE).not.toMatch(/^\s*(import|export)\s/m)
    expect(SOURCE).toMatch(/Setup:/)
    expect(SOURCE).toMatch(/refreshAfterDate/)
    expect(SOURCE).not.toContain('\u2014')
  })
})
