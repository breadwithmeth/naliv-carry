import type { AtRule, Declaration, Plugin, Rule } from 'postcss'

/**
 * Совместимость CSS со старыми WebView (Telegram на Android 5–9 с необновлённым Chrome,
 * iOS 12–14), которые ещё встречаются у курьеров.
 *
 * 1. Логические свойства (padding-inline, margin-block, border-block-end-color…) заменяются
 *    физическими: Chrome < 87 и iOS < 14.5 их не понимают и просто отбрасывают. Приложение
 *    только слева направо, поэтому inline-start = left.
 * 2. Для flex-контейнеров с gap добавляется запасное правило `.no-flex-gap … > * + *` с margin.
 *    Flex-gap есть только с Chrome 84 и iOS 14.1. Класс `no-flex-gap` ставит на <html>
 *    проверка в index.html, и только там, где flex-gap не работает. На современных
 *    устройствах эти правила не срабатывают.
 */

const SIDES: Record<string, [string, string]> = {
  inline: ['left', 'right'],
  block: ['top', 'bottom'],
}

const EDGE: Record<string, string> = {
  'inline-start': 'left',
  'inline-end': 'right',
  'block-start': 'top',
  'block-end': 'bottom',
}

/** Делит значение по пробелам верхнего уровня: `calc(a * -1) 0` → ['calc(a * -1)', '0']. */
function splitTopLevel(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const ch of value.trim()) {
    if (ch === '(') depth += 1
    if (ch === ')') depth -= 1
    if (/\s/.test(ch) && depth === 0) {
      if (current) parts.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  if (current) parts.push(current)
  return parts
}

function replaceLogicalDeclaration(decl: Declaration): void {
  const prop = decl.prop.toLowerCase()

  // padding-inline / margin-block / inset-inline … (одно или два значения)
  const pair = /^(padding|margin|inset|border)-(inline|block)$/.exec(prop)
  if (pair) {
    const [, base, axis] = pair
    const [first, second] = splitTopLevel(decl.value)
    const [startSide, endSide] = SIDES[axis]
    const name = (side: string) => (base === 'inset' ? side : `${base}-${side}`)
    // border-inline: 1px solid — одно значение на обе стороны, не делим.
    const startValue = base === 'border' ? decl.value : first
    const endValue = base === 'border' ? decl.value : (second ?? first)
    decl.cloneBefore({ prop: name(startSide), value: startValue })
    decl.cloneBefore({ prop: name(endSide), value: endValue })
    decl.remove()
    return
  }

  // padding-inline-start / border-block-end-color / inset-inline-end …
  const edge = /^(padding|margin|inset|border)-(inline|block)-(start|end)(-.+)?$/.exec(prop)
  if (edge) {
    const [, base, axis, position, suffix = ''] = edge
    const side = EDGE[`${axis}-${position}`]
    const name = base === 'inset' ? side : `${base}-${side}${suffix}`
    decl.cloneBefore({ prop: name })
    decl.remove()
  }
}

function flexGapFallback(rule: Rule): Rule | null {
  let display = ''
  let direction = 'row'
  let rowGap: string | undefined
  let columnGap: string | undefined

  rule.each((node) => {
    if (node.type !== 'decl') return
    const prop = node.prop.toLowerCase()
    if (prop === 'display') display = node.value.trim()
    if (prop === 'flex-direction') direction = node.value.trim()
    if (prop === 'flex-flow') direction = splitTopLevel(node.value)[0] ?? direction
    if (prop === 'gap') {
      const [first, second] = splitTopLevel(node.value)
      rowGap = first
      columnGap = second ?? first
    }
    if (prop === 'row-gap') rowGap = node.value
    if (prop === 'column-gap') columnGap = node.value
  })

  if (display !== 'flex' && display !== 'inline-flex') return null
  if (direction.endsWith('-reverse')) return null

  const isColumn = direction === 'column'
  const gap = isColumn ? rowGap : columnGap
  if (!gap || gap === '0' || gap === 'normal') return null

  const fallback = rule.clone({
    selectors: rule.selectors.map((selector) => `.no-flex-gap ${selector} > * + *`),
  })
  fallback.removeAll()
  fallback.append({ prop: isColumn ? 'margin-top' : 'margin-left', value: gap })
  return fallback
}

function isInsideKeyframes(rule: Rule): boolean {
  let parent = rule.parent
  while (parent && parent.type !== 'root') {
    if (parent.type === 'atrule' && /keyframes$/i.test((parent as AtRule).name)) return true
    parent = parent.parent
  }
  return false
}

export function legacyCssCompat(): Plugin {
  return {
    postcssPlugin: 'naliv-legacy-css-compat',
    OnceExit(root, { result }) {
      // Только собственные стили: antd и сброс приводит к совместимому виду StyleProvider.
      const file = root.source?.input.file ?? result.opts.from ?? ''
      if (file.includes('node_modules')) return

      root.walkDecls((decl) => replaceLogicalDeclaration(decl))

      const fallbacks: Array<[Rule, Rule]> = []
      root.walkRules((rule) => {
        if (isInsideKeyframes(rule)) return
        const fallback = flexGapFallback(rule)
        if (fallback) fallbacks.push([rule, fallback])
      })
      for (const [rule, fallback] of fallbacks) {
        rule.after(fallback)
      }
    },
  }
}
