import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setup, useTestContext } from '@nuxt/test-utils'
import type { NuxtConfig } from '@nuxt/schema'
import { describe, it, expect } from 'vitest'

const fixture = fileURLToPath(new URL(`../../${process.env.TEST_PLAYGROUND || 'playground'}`, import.meta.url))

describe('ssr: false, @nuxt/vite-server, csp off', async () => {
  await setup({
    server: false,
    build: true,
    fixture,
    nuxtConfig: { ssr: false, server: { builder: '@nuxt/vite-server' } } as NuxtConfig,
  })

  it('adds the script to the static HTML once', async () => {
    const ctx = useTestContext()
    const html = await readFile(join(ctx.nuxt!.options.nitro.output!.dir!, 'public/index.html'), 'utf-8')
    expect(html.match(/getStorageValue\('localStorage', 'nuxt-color-mode'\)/g)).toHaveLength(1)
  })
})

describe.runIf(process.env.TEST_PLAYGROUND === 'playground-v5')('ssr: false, @nuxt/vite-server, csp: true', async () => {
  await setup({
    server: false,
    build: true,
    fixture,
    nuxtConfig: { ssr: false, csp: true, server: { builder: '@nuxt/vite-server' } } as NuxtConfig,
  })

  it('adds the script to the static HTML once', async () => {
    const ctx = useTestContext()
    const html = await readFile(join(ctx.nuxt!.options.nitro.output!.dir!, 'public/index.html'), 'utf-8')
    expect(html).toContain('http-equiv="Content-Security-Policy"')
    expect(html.match(/getStorageValue\('localStorage', 'nuxt-color-mode'\)/g)).toHaveLength(1)
  })
})
