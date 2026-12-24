import { createPage, url } from '@nuxt/test-utils/e2e'
import type { Nuxt, NuxtConfig } from '@nuxt/schema'
import { describe, expect, it } from 'vitest'
import { setupBrowser } from '../browser'

function enableCsp(_: unknown, nuxt: Nuxt) {
  Object.assign(nuxt.options, { csp: { nonce: true, reportOnly: false, directives: { 'script-src': ['\'strict-dynamic\''] } } })
}

const pages: Record<string, NuxtConfig & { csp?: boolean }> = {
  'rendered per request': {},
  'cached': { routeRules: { '/': { isr: true } } },
  'prerendered': { routeRules: { '/': { prerender: true } } },
  'ssr: false': { ssr: false },
  'enabled by a later module': { csp: false, modules: ['../src/module', enableCsp] },
}

async function createDarkPage() {
  const page = await createPage(undefined, { colorScheme: 'light' })
  await page.addInitScript(() => {
    localStorage.setItem('nuxt-color-mode', 'dark')
    let helper: unknown
    const state = { runs: 0, violations: [] as string[] }
    Object.assign(window, { __csp: state })
    Object.defineProperty(window, '__NUXT_COLOR_MODE__', {
      get: () => helper,
      set: (value) => {
        helper = value
        state.runs++
      },
    })
    document.addEventListener('securitypolicyviolation', event => state.violations.push(event.effectiveDirective))
  })
  return page
}

const readState = () => ({
  ...(window as any).__csp,
  scripts: [...document.scripts].filter(script => script.textContent.includes('getStorageValue')).length,
  className: document.documentElement.className,
})

const expected = { runs: 1, violations: [], scripts: 1, className: 'dark-mode' }

describe.runIf(process.env.TEST_PLAYGROUND === 'playground-v5')('csp: true', () => {
  describe.each(Object.entries(pages))('%s', async (_, nuxtConfig) => {
    await setupBrowser({ csp: true, ...nuxtConfig } as NuxtConfig)

    it('applies the stored color mode without the app JavaScript', async () => {
      const page = await createDarkPage()
      await page.route('**/_nuxt/**/*.js', route => route.abort())
      const response = await page.goto(url('/'))
      const policy = response!.headers()['content-security-policy'] || await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
      expect(policy).toContain('script-src')
      expect(await page.evaluate(readState)).toEqual(expected)
      await page.close()
    })

    it('runs the script once', async () => {
      const page = await createDarkPage()
      await page.goto(url('/'), { waitUntil: 'hydration' })
      await page.evaluate(() => window.useNuxtApp!().$router.push('/light'))
      await expect.poll(() => page.evaluate(readState)).toEqual({ ...expected, className: 'light-mode' })
      await page.evaluate(() => window.useNuxtApp!().$router.push('/'))
      await expect.poll(() => page.evaluate(readState)).toEqual(expected)
      await page.close()
    })
  })
})
