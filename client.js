const SETTINGS_SCOPE = Object.freeze({ kind: 'global' })
const BOOLEAN_SETTING_KEYS = Object.freeze([
  'shiftJisEnabled',
  'asciiMojibakeEnabled',
  'scramblePositions',
  'blockMojibakeEnabled',
  'preserveLineBreaks',
  'injectWhitespaceOnly',
  'injectAttachmentsOnly',
])
const SETTINGS_DEFAULTS = Object.freeze({
  shiftJisEnabled: true,
  asciiMojibakeEnabled: false,
  scramblePositions: false,
  blockMojibakeEnabled: false,
  preserveLineBreaks: true,
  lineBreakCount: 1,
  injectWhitespaceOnly: false,
  injectAttachmentsOnly: false,
})
const LINE_BREAK_COUNT_MIN = 1
const LINE_BREAK_COUNT_MAX = 20
const RANDOM_INJECTION_LENGTH = 12
export const ASCII_MOJIBAKE_ALPHABET = Object.freeze(Array.from('!@#$%^&*()_+-=[]{};:,.<>/?\\|~'))
const VISIBLE_RANGES = Object.freeze([
  [0x3041, 0x3096],
  [0x30a1, 0x30fa],
  [0x4e00, 0x9fff],
  [0xff01, 0xff5e],
])
const utf8Encoder = new globalThis.TextEncoder()
const shiftJisDecoder = new globalThis.TextDecoder('shift_jis')

/** @type {number} */
let sendSequence = 0

export async function activate(ctx) {
  const settings = { ...SETTINGS_DEFAULTS }

  function readEntries(entries) {
    for (const key of BOOLEAN_SETTING_KEYS) settings[key] = SETTINGS_DEFAULTS[key]
    settings.lineBreakCount = SETTINGS_DEFAULTS.lineBreakCount
    for (const entry of entries) {
      if (BOOLEAN_SETTING_KEYS.includes(entry.key) && typeof entry.value === 'boolean') {
        settings[entry.key] = entry.value
      } else if (entry.key === 'lineBreakCount') {
        settings.lineBreakCount = clampLineBreakCount(entry.value)
      }
    }
  }

  try {
    readEntries(await ctx.configs.list({ scope: SETTINGS_SCOPE }))
  } catch (error) {
    logWarn(ctx, '乱码设置读取失败，使用默认值', 'shift-jis-composer.settings_load_failed', {
      error: errorMessage(error),
    })
  }

  ctx.configs.subscribe({ scope: SETTINGS_SCOPE }, readEntries)

  ctx.composerTransforms.register('shift-jis', input => {
    const transformed = transformComposerText(input.content, input.attachmentCount, settings, nextSeed())
    if (transformed === undefined) return
    notifyReplacement(ctx)
    return { content: transformed }
  })
}

/**
 * @param {string} content
 * @param {number} attachmentCount
 * @param {{
 *   shiftJisEnabled: boolean,
 *   asciiMojibakeEnabled: boolean,
 *   scramblePositions: boolean,
 *   blockMojibakeEnabled: boolean,
 *   preserveLineBreaks: boolean,
 *   lineBreakCount: number,
 *   injectWhitespaceOnly: boolean,
 *   injectAttachmentsOnly: boolean,
 * }} settings
 * @param {number} seed
 * @returns {string | undefined}
 */
export function transformComposerText(content, attachmentCount, settings, seed) {
  const hasVisibleText = /\S/.test(content)
  let transformed

  if (content.length === 0) {
    if (!settings.injectAttachmentsOnly || attachmentCount === 0) return undefined
    transformed = randomVisibleText(seed, RANDOM_INJECTION_LENGTH)
  } else if (!hasVisibleText) {
    transformed = settings.injectWhitespaceOnly
      ? `${content}${randomVisibleText(seed, RANDOM_INJECTION_LENGTH)}`
      : content
  } else {
    transformed = isAsciiText(content)
      ? randomizeAscii(content, seed)
      : settings.shiftJisEnabled !== false
        ? shiftJisMojibake(content)
        : content
    if (settings.asciiMojibakeEnabled === true) {
      transformed = asciiMojibake(transformed, (seed ^ 0xa5a5a5a5) >>> 0)
    }
    if (settings.scramblePositions === true) {
      transformed = scrambleVisibleCharacters(transformed, (seed ^ 0x85ebca6b) >>> 0)
    }
    if (settings.blockMojibakeEnabled === true) {
      transformed = blockMojibake(transformed, (seed ^ 0x27d4eb2f) >>> 0)
    }
  }

  transformed = applyLineBreakPolicy(transformed, settings)
  return transformed === content ? undefined : transformed
}

/** UTF-8 bytes decoded as Shift-JIS, matching the original mojibake behavior. */
export function shiftJisMojibake(content) {
  return shiftJisDecoder.decode(utf8Encoder.encode(content))
}

/** Keep ASCII formatting; randomize visible letters and digits so English changes too. */
export function randomizeAscii(content, seed) {
  const random = mulberry32(seed)
  let result = ''
  for (const character of content) {
    if (!/[A-Za-z0-9]/.test(character)) {
      result += character
      continue
    }
    result += randomVisibleCharacter(random)
  }
  return result
}

/** Map every non-whitespace code point to one character from a limited ASCII alphabet. */
export function asciiMojibake(content, seed) {
  const random = mulberry32(seed)
  let result = ''
  for (const character of content) {
    if (/\s/.test(character)) {
      result += character
      continue
    }
    result += ASCII_MOJIBAKE_ALPHABET[Math.floor(random() * ASCII_MOJIBAKE_ALPHABET.length)]
  }
  return result
}

/** @param {number} seed @param {number} length */
export function randomVisibleText(seed, length) {
  const random = mulberry32(seed)
  let result = ''
  for (let index = 0; index < length; index += 1) result += randomVisibleCharacter(random)
  return result
}

/**
 * Shuffle visible characters while keeping whitespace and line breaks in place.
 * This preserves length and line structure but destroys the original order.
 */
export function scrambleVisibleCharacters(content, seed) {
  const characters = Array.from(content)
  const visibleIndexes = []
  for (let index = 0; index < characters.length; index += 1) {
    if (!/\s/.test(characters[index])) visibleIndexes.push(index)
  }
  if (visibleIndexes.length < 2) return content

  const shuffled = visibleIndexes.map(index => characters[index])
  const random = mulberry32(seed)
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1))
    const value = shuffled[index]
    shuffled[index] = shuffled[target]
    shuffled[target] = value
  }
  if (shuffled.every((character, index) => character === characters[visibleIndexes[index]])) {
    const value = shuffled[0]
    shuffled[0] = shuffled[1]
    shuffled[1] = value
  }
  for (let index = 0; index < visibleIndexes.length; index += 1) {
    characters[visibleIndexes[index]] = shuffled[index]
  }
  return characters.join('')
}

/**
 * Replace random contiguous visible blocks with fresh visible characters. This
 * runs after the regular mojibake and position shuffle and touches only part
 * of the content.
 */
export function blockMojibake(content, seed) {
  const characters = Array.from(content)
  const random = mulberry32(seed)
  const visibleIndexes = []
  for (let index = 0; index < characters.length; index += 1) {
    if (!/\s/.test(characters[index])) visibleIndexes.push(index)
  }
  if (visibleIndexes.length === 0) return content

  let cursor = 0
  let selectedAny = false
  while (cursor < characters.length) {
    if (/\s/.test(characters[cursor])) {
      cursor += 1
      continue
    }
    if (!selectedAny || random() < 0.32) {
      const blockLength = 2 + Math.floor(random() * 5)
      let replaced = 0
      while (cursor < characters.length && replaced < blockLength && !/\s/.test(characters[cursor])) {
        characters[cursor] = randomVisibleCharacter(random)
        cursor += 1
        replaced += 1
      }
      selectedAny = true
      continue
    }
    cursor += 1
  }

  const result = characters.join('')
  if (result !== content) return result

  // Ensure the option has an observable effect when there are enough visible
  // characters, even in the extremely unlikely case that every random pick hit
  // the original character.
  const first = visibleIndexes[0]
  const second = visibleIndexes[1]
  if (second === undefined) {
    characters[first] = randomVisibleCharacter(random)
  } else {
    const value = characters[first]
    characters[first] = characters[second]
    characters[second] = value
  }
  return characters.join('')
}

/** Preserve/remove original line breaks and expand each break by the configured count. */
export function applyLineBreakPolicy(content, settings) {
  const normalized = content.replace(/\r\n?/g, '\n')
  if (settings.preserveLineBreaks === false) return normalized.replace(/\n/g, ' ')
  return normalized.replace(/\n/g, '\n'.repeat(clampLineBreakCount(settings.lineBreakCount)))
}

export function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 0x100000000
  }
}

function clampLineBreakCount(value) {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return SETTINGS_DEFAULTS.lineBreakCount
  return Math.min(LINE_BREAK_COUNT_MAX, Math.max(LINE_BREAK_COUNT_MIN, Math.trunc(number)))
}

function randomVisibleCharacter(random) {
  const [start, end] = VISIBLE_RANGES[Math.floor(random() * VISIBLE_RANGES.length)]
  return String.fromCodePoint(start + Math.floor(random() * (end - start + 1)))
}

function isAsciiText(content) {
  for (const character of content) {
    if ((character.codePointAt(0) ?? 0) > 0x7f) return false
  }
  return true
}

function nextSeed() {
  sendSequence = (sendSequence + 1) >>> 0
  return (Date.now() ^ Math.imul(sendSequence, 0x9e3779b1)) >>> 0
}

function notifyReplacement(ctx) {
  void ctx.notifications.show({
    message: '内容已被替换，玩得开心！',
    level: 'info',
  }).catch(error => {
    logWarn(ctx, '提交通知发送失败', 'shift-jis-composer.notification_failed', {
      error: errorMessage(error),
    })
  })
}

function logWarn(ctx, message, event, data) {
  try {
    ctx.logger.warn(message, { event, data })
  } catch {
    // Logging must never block or break a submission.
  }
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}
