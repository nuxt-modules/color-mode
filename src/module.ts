import { existsSync, promises as fsp } from 'node:fs'
import { resolve } from 'pathe'
import { addPlugin, addTemplate, defineNuxtModule, addComponent, addImports, addRendererPlugin, addVitePlugin, createResolver } from '@nuxt/kit'
import { readPackageJSON } from 'pkg-types'
import { resolveModulePath } from 'exsolve'
import { isGreaterThanOrEqual } from 'verkit'
import { defu } from 'defu'

import { name, version } from '../package.json'
import type { ColorModeStorage } from './runtime/types'

const DEFAULTS: ModuleOptions = {
  preference: 'system',
  fallback: 'light',
  globalName: '__NUXT_COLOR_MODE__',
  componentName: 'ColorScheme',
  classPrefix: '',
  classSuffix: '',
  dataValue: '',
  storageKey: 'nuxt-color-mode',
  storage: 'localStorage',
  cookieAttrs: undefined,
  disableTransition: false,
  persistOnLoad: true,
}

export default defineNuxtModule({
  meta: {
    name,
    version,
    configKey: 'colorMode',
  },
  defaults: DEFAULTS,
  async setup(options, nuxt) {
    const resolver = createResolver(import.meta.url)

    // Read script from disk and add to options
    // `script.min.js` is only generated for the published package, use the source in development
    const minifiedScriptPath = resolver.resolve('./script.min.js')
    const scriptPath = existsSync(minifiedScriptPath) ? minifiedScriptPath : resolver.resolve('./script.js')
    const scriptT = await fsp.readFile(scriptPath, 'utf-8')
    type ScriptOption = 'storageKey' | 'preference' | 'globalName' | 'classPrefix' | 'classSuffix' | 'dataValue' | 'fallback'
    options.script = scriptT.replace(/<%= options\.([^ ]+) %>/g, (_, option: ScriptOption) => options[option]).trim()

    if (options.storage === 'cookie') {
      options.cookieAttrs = defu(options.cookieAttrs, { maxAge: 31536000, path: '/' })
    }

    // Expose cookie attributes via public runtime config so they (e.g. the
    // `domain`) can be overridden per-deployment at runtime — for example
    // `NUXT_PUBLIC_COLOR_MODE_COOKIE_ATTRS_DOMAIN=example.com` — without a rebuild.
    // Any user-provided `runtimeConfig.public.colorMode` value is deep-merged on
    // top of the module default, so overriding a single attribute (e.g. `domain`)
    // doesn't require repeating the rest (`maxAge`, `path`, ...).
    nuxt.options.runtimeConfig.public.colorMode = defu(
      nuxt.options.runtimeConfig.public.colorMode as Record<string, unknown> | undefined,
      { cookieAttrs: options.cookieAttrs },
    )

    // Inject options via virtual template
    const storageTypes: Record<ColorModeStorage, `"${ColorModeStorage}"`> = {
      cookie: '"cookie"',
      localStorage: '"localStorage"',
      sessionStorage: '"sessionStorage"',
    }
    addTemplate({
      filename: 'color-mode-options.mjs',
      getContents: () => Object.entries(options).map(([key, value]) =>
        (key === 'storage' ? `/** @type {${Object.values(storageTypes).join(' | ')}} */\n` : '')
        + (key === 'cookieAttrs' ? `/** @type {Record<string, unknown> | undefined} */\n` : '')
        + `export const ${key} = ${JSON.stringify(value, null, 2)}
      `).join('\n'),
    })

    const runtimeDir = resolver.resolve('./runtime')
    nuxt.options.build.transpile.push(runtimeDir)

    // Add plugins
    for (const template of ['plugin.client', 'plugin.server']) {
      addPlugin(resolve(runtimeDir, template))
    }

    addComponent({ name: options.componentName, filePath: resolve(runtimeDir, 'component.vue') })
    addImports({ name: 'useColorMode', as: 'useColorMode', from: resolve(runtimeDir, 'composables') })

    // inject script
    // TODO: register the script with `addServerTemplate` and have the renderer plugin
    // import it, instead of writing the plugin to the buildDir, once server templates
    // resolve with any server builder (https://github.com/nuxt/nuxt/pull/37264).
    const rendererPlugin = addTemplate({
      filename: 'color-mode-renderer.mjs',
      write: true,
      getContents: () => {
        const script = JSON.stringify(`<script>${options.script}</script>`)
        return `export default ({ hooks }) => {
  hooks.hook('render:html', (html) => {
    html.head.push(${script})
  })
}
`
      },
    })
    addRendererPlugin({
      nuxt: rendererPlugin.dst,
      nitro2: rendererPlugin.dst,
      nitro3: rendererPlugin.dst,
    })

    // HTML entries that raw Vite processes (e.g. Storybook's preview iframe)
    // are not rendered by Nuxt, so they get the script from this hook. Nuxt's
    // own client build has no HTML entry, so it is a no-op there.
    addVitePlugin({
      name: 'nuxt-color-mode:script',
      transformIndexHtml: () => [{ tag: 'script', children: options.script, injectTo: 'head' }],
    })

    // @ts-expect-error module may not be installed
    nuxt.hook('tailwindcss:config', async (tailwindConfig) => {
      const tailwind = resolveModulePath('tailwindcss', { from: nuxt.options.modulesDir, try: true }) || 'tailwindcss'
      const isAfter341 = await readPackageJSON(tailwind).then(twPkg => isGreaterThanOrEqual(twPkg.version || '3.0.0', '3.4.1'))
      tailwindConfig.darkMode = tailwindConfig.darkMode ?? [isAfter341 ? 'selector' : 'class', `[class~="${options.classPrefix}dark${options.classSuffix}"]`]
    })
  },
})

export interface ModuleOptions {
  /**
   * The default value of $colorMode.preference
   * @default `system`
   */
  preference: string
  /**
   * Fallback value if no system preference found
   * @default `light`
   */
  fallback: string
  /**
   * @default `__NUXT_COLOR_MODE__`
   */
  globalName: string
  /**
   * @default `ColorScheme`
   */
  componentName: string
  /**
   * @default ''
   */
  classPrefix: string
  /**
   * @default ''
   */
  classSuffix: string
  /**
   * Whether to add a data attribute to the html tag. If set, it defines the key of the data attribute.
   * For example, setting this to `theme` will output `<html data-theme="dark">` if dark mode is enabled.
   * @default ''
   */
  dataValue: string
  /**
   * @default 'nuxt-color-mode'
   */
  storageKey: string
  /**
   * The default storage
   * @default `localStorage`
   */
  storage?: ColorModeStorage
  /**
   * Storage cookie's attributes
   */
  cookieAttrs?: Record<string, unknown>
  /**
   * The script that will be injected into the head of the page
   */
  script?: string
  /**
   * Disable transition on switch
   *
   * @see https://paco.me/writing/disable-theme-transitions
   * @default false
   */
  disableTransition?: boolean
  /**
   * Save the preference to storage when the page loads, before any change.
   * Set it to `false` to write only once the preference changes, so a visitor
   * who never chose keeps following the configured `preference`.
   *
   * @default true
   */
  persistOnLoad?: boolean
}
