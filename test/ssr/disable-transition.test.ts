import { createPage, url } from '@nuxt/test-utils/e2e'
import type { NuxtConfig } from '@nuxt/schema'
import { describe, expect, it } from 'vitest'
import { getColorMode, setupBrowser } from '../browser'

describe('disableTransition: true, csp: true', async () => {
  await setupBrowser({ csp: true, colorMode: { disableTransition: true } } as NuxtConfig)

  it('changes the color mode without running transitions', async () => {
    const page = await createPage(undefined, { colorScheme: 'light' })
    await page.goto(url('/'), { waitUntil: 'hydration' })
    const result = await page.evaluate(async () => {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync('h1 { opacity: 1; transition: opacity 50ms } .dark-mode h1 { opacity: 0.5 }')
      document.adoptedStyleSheets = [sheet]

      const heading = document.body.appendChild(document.createElement('h1'))
      let transitions = 0
      heading.addEventListener('transitionrun', () => transitions++)
      const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)))
      await nextFrame()

      window.useNuxtApp!().$colorMode.preference = 'dark'
      await nextFrame()
      await nextFrame()
      const disabled = { transitions, opacity: getComputedStyle(heading).opacity }

      document.documentElement.classList.remove('dark-mode')
      await nextFrame()
      await nextFrame()
      return { disabled, transitionsAfter: transitions, sheets: document.adoptedStyleSheets.length }
    })
    expect(result).toEqual({ disabled: { transitions: 0, opacity: '0.5' }, transitionsAfter: 1, sheets: 1 })
    expect(await getColorMode(page)).toMatchObject({ preference: 'dark', value: 'dark' })
    await page.close()
  })
})
