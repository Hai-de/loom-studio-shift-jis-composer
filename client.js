const SETTINGS_SCOPE = Object.freeze({ kind: 'global' })
const SETTING_KEYS = Object.freeze(['injectWhitespaceOnly', 'injectAttachmentsOnly', 'scramblePositions'])
const SETTINGS_DEFAULTS = Object.freeze({
  injectWhitespaceOnly: false,
  injectAttachmentsOnly: false,
  scramblePositions: false,
})
const RANDOM_INJECTION_LENGTH = 12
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
    for (const key of SETTING_KEYS) settings[key] = SETTINGS_DEFAULTS[key]
    for (const entry of entries) {
      if (SETTING_KEYS.includes(entry.key) && typeof entry.value === 'boolean') settings[entry.key] = entry.value
    }
  }

  try {
    readEntries(await ctx.configs.list({ scope: SETTINGS_SCOPE }))
  } catch (error) {
    logWarn(ctx, 'Shift-JIS 设置读取失败，使用默认值', 'shift-jis-composer.settings_load_failed', {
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
 * @param {{ injectWhitespaceOnly: boolean, injectAttachmentsOnly: boolean, scramblePositions: boolean }} settings
 * @param {number} seed
 * @returns {string | undefined}
 */
export function transformComposerText(content, attachmentCount, settings, seed) {
  const hasVisibleText = /\S/.test(content)
  let transformed

  if (!hasVisibleText) {
    if (content.length === 0) {
      transformed = settings.injectAttachmentsOnly && attachmentCount > 0
        ? randomVisibleText(seed, RANDOM_INJECTION_LENGTH)
        : undefined
    } else {
      transformed = settings.injectWhitespaceOnly
        ? `${content}${randomVisibleText(seed, RANDOM_INJECTION_LENGTH)}`
        : undefined
    }
  } else if (isAsciiText(content)) {
    const randomized = randomizeAscii(content, seed)
    transformed = randomized === content ? undefined : randomized
  } else {
    const mojibake = shiftJisMojibake(content)
    transformed = mojibake === content ? undefined : mojibake
  }

  return transformed !== undefined && settings.scramblePositions
    ? scrambleVisibleCharacters(transformed, (seed ^ 0x85ebca6b) >>> 0)
    : transformed
}

/** UTF-8 bytes decoded as Shift-JIS, matching the confirmed mojibake behavior. */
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

/** @param {number} seed @param {number} length */
export function randomVisibleText(seed, length) {
  const random = mulberry32(seed)
  let result = ''
  for (let index = 0; index < length; index += 1) result += randomVisibleCharacter(random)
  return result
}

/**
 * Shuffle visible characters while keeping whitespace and line breaks in place.
 * This preserves length and readability of the line structure but destroys the
 * original character order.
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
    logWarn(ctx, 'Shift-JIS 提交通知发送失败', 'shift-jis-composer.notification_failed', {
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
