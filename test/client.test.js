import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  activate,
  applyLineBreakPolicy,
  ASCII_MOJIBAKE_ALPHABET,
  asciiMojibake,
  blockMojibake,
  randomizeAscii,
  randomVisibleText,
  scrambleVisibleCharacters,
  shiftJisMojibake,
  transformComposerText,
} from '../client.js'

const defaults = {
  shiftJisEnabled: true,
  asciiMojibakeEnabled: false,
  scramblePositions: false,
  blockMojibakeEnabled: false,
  preserveLineBreaks: true,
  lineBreakCount: 1,
  injectWhitespaceOnly: false,
  injectAttachmentsOnly: false,
}

test('converts UTF-8 text through the Shift-JIS decoder', () => {
  assert.equal(shiftJisMojibake('你好，世界！'), '菴�螂ｽ�御ｸ也阜��')
  assert.equal(shiftJisMojibake('こんにちは'), '縺薙ｓ縺ｫ縺｡縺ｯ')
  assert.equal(shiftJisMojibake('Hello, world!'), 'Hello, world!')
})

test('randomizes ASCII letters and digits while preserving formatting', () => {
  const output = randomizeAscii('Hello, world! 123\nNext', 12345)
  assert.notEqual(output, 'Hello, world! 123\nNext')
  assert.match(output, /, \S+! \S+\n\S+$/)
  assert.equal(output.length, 'Hello, world! 123\nNext'.length)
  assert.equal(randomizeAscii('Hello, world! 123\nNext', 12345), output)
  assert.notEqual(randomizeAscii('Hello, world! 123\nNext', 54321), output)
})

test('generates only visible random text', () => {
  const output = randomVisibleText(7, 12)
  assert.equal(Array.from(output).length, 12)
  for (const character of output) {
    const codePoint = character.codePointAt(0)
    assert.ok(codePoint >= 0x3041)
    assert.ok(!(codePoint >= 0xd800 && codePoint <= 0xdfff))
  }
})

test('maps every non-whitespace character to the limited ASCII alphabet', () => {
  const original = '你好 ABC\nこんにちは'
  const output = asciiMojibake(original, 12345)
  assert.notEqual(output, original)
  assert.equal(Array.from(output).length, Array.from(original).length)
  for (let index = 0; index < original.length; index += 1) {
    if (/\s/.test(original[index])) assert.equal(output[index], original[index])
    else assert.ok(ASCII_MOJIBAKE_ALPHABET.includes(output[index]))
  }
  assert.equal(asciiMojibake(original, 12345), output)
  assert.notEqual(asciiMojibake(original, 54321), output)
})

test('corrupts only random visible blocks and preserves line structure', () => {
  const original = 'abcdefghij klmnopqrst\nuvwxyz0123456789'
  const output = blockMojibake(original, 98765)
  assert.notEqual(output, original)
  assert.equal(Array.from(output).length, Array.from(original).length)
  let changed = 0
  let visible = 0
  const originalCharacters = Array.from(original)
  const outputCharacters = Array.from(output)
  for (let index = 0; index < originalCharacters.length; index += 1) {
    if (/\s/.test(originalCharacters[index])) assert.equal(outputCharacters[index], originalCharacters[index])
    else {
      visible += 1
      if (originalCharacters[index] !== outputCharacters[index]) changed += 1
    }
  }
  assert.ok(changed > 0)
  assert.ok(changed < visible)
  assert.equal(blockMojibake(original, 98765), output)
  assert.notEqual(blockMojibake(original, 11111), output)
})

test('applies configurable line break preservation and expansion', () => {
  assert.equal(
    applyLineBreakPolicy('a\r\nb\nc', { preserveLineBreaks: true, lineBreakCount: 2 }),
    'a\n\nb\n\nc',
  )
  assert.equal(
    applyLineBreakPolicy('a\r\nb\nc', { preserveLineBreaks: false, lineBreakCount: 5 }),
    'a b c',
  )
  assert.equal(
    transformComposerText('あ\r\nい', 0, { ...defaults, shiftJisEnabled: false, lineBreakCount: 3 }, 1),
    'あ\n\n\nい',
  )
  assert.equal(
    transformComposerText('あ\r\nい', 0, { ...defaults, shiftJisEnabled: false, preserveLineBreaks: false }, 1),
    'あ い',
  )
})

test('can disable Shift-JIS while enabling the new ASCII mojibake layer', () => {
  assert.equal(transformComposerText('你好', 0, { ...defaults, shiftJisEnabled: false }, 1), undefined)
  const output = transformComposerText('你好 ABC', 0, {
    ...defaults,
    shiftJisEnabled: false,
    asciiMojibakeEnabled: true,
  }, 123)
  for (const character of output) {
    if (!/\s/.test(character)) assert.ok(ASCII_MOJIBAKE_ALPHABET.includes(character))
  }
  assert.equal(output.includes('你好'), false)
})

test('stacks ASCII mojibake, position scrambling, and block mojibake', () => {
  const output = transformComposerText('你好，世界！', 0, {
    ...defaults,
    asciiMojibakeEnabled: true,
    scramblePositions: true,
    blockMojibakeEnabled: true,
  }, 456)
  assert.notEqual(output, '菴�螂ｽ�御ｸ也阜��')
  assert.equal(Array.from(output).length, Array.from('菴�螂ｽ�御ｸ也阜��').length)
  assert.equal(transformComposerText('你好，世界！', 0, {
    ...defaults,
    asciiMojibakeEnabled: true,
    scramblePositions: true,
    blockMojibakeEnabled: true,
  }, 456), output)
})

test('scrambles visible character positions while preserving whitespace and line structure', () => {
  const original = '你好 世界\nShift-JIS'
  const scrambled = scrambleVisibleCharacters(original, 12345)
  assert.notEqual(scrambled, original)
  assert.equal(scrambled.length, original.length)
  for (let index = 0; index < original.length; index += 1) {
    if (/\s/.test(original[index])) assert.equal(scrambled[index], original[index])
  }
  assert.deepEqual(
    Array.from(scrambled).filter(character => !/\s/.test(character)).sort(),
    Array.from(original).filter(character => !/\s/.test(character)).sort(),
  )
  assert.equal(scrambleVisibleCharacters(original, 12345), scrambled)
  assert.notEqual(scrambleVisibleCharacters(original, 54321), scrambled)
})

test('applies whitespace and attachment injection settings independently', () => {
  assert.equal(transformComposerText('你好，世界！', 0, defaults, 1), '菴�螂ｽ�御ｸ也阜��')
  const mojibake = shiftJisMojibake('你好，世界！')
  assert.equal(
    transformComposerText('你好，世界！', 0, { ...defaults, scramblePositions: true }, 1),
    scrambleVisibleCharacters(mojibake, (1 ^ 0x85ebca6b) >>> 0),
  )
  assert.equal(transformComposerText('Hello', 0, defaults, 1).includes('Hello'), false)
  assert.equal(transformComposerText('   \n', 1, defaults, 1), undefined)
  assert.equal(transformComposerText('', 1, defaults, 1), undefined)
  assert.ok(transformComposerText('   \n', 1, { ...defaults, injectWhitespaceOnly: true }, 1).startsWith('   \n'))
  assert.equal(Array.from(transformComposerText('', 1, { ...defaults, injectAttachmentsOnly: true }, 1)).length, 12)
  assert.equal(transformComposerText('', 0, { ...defaults, injectAttachmentsOnly: true }, 1), undefined)
})

test('registers the transform and sends the exact submit-time info notification', async () => {
  let registered
  let settingsHandler
  const notifications = []
  const context = {
    configs: {
      list: async () => [],
      subscribe: (_query, handler) => { settingsHandler = handler; return { dispose() {} } },
    },
    composerTransforms: {
      register: (id, transform) => { registered = { id, transform }; return { dispose() {} } },
    },
    notifications: {
      show: async notification => { notifications.push(notification) },
    },
    logger: { warn() {} },
  }

  await activate(context)
  assert.equal(registered.id, 'shift-jis')
  assert.deepEqual(registered.transform({ surface: 'narrative', content: '你好，世界！', attachmentCount: 0 }), {
    content: '菴�螂ｽ�御ｸ也阜��',
  })
  assert.deepEqual(notifications, [{ message: '内容已被替换，玩得开心！', level: 'info' }])

  assert.equal(registered.transform({ surface: 'agent', content: '   ', attachmentCount: 1 }), undefined)
  settingsHandler([{ key: 'injectWhitespaceOnly', value: true }])
  assert.ok(registered.transform({ surface: 'agent', content: '   ', attachmentCount: 1 }).content.startsWith('   '))
  assert.equal(notifications.length, 2)

  settingsHandler([{ key: 'scramblePositions', value: true }])
  const scrambled = registered.transform({ surface: 'narrative', content: '你好，世界！', attachmentCount: 0 })
  assert.notEqual(scrambled.content, '菴�螂ｽ�御ｸ也阜��')
  assert.equal(scrambled.content.length, '菴�螂ｽ�御ｸ也阜��'.length)
  assert.equal(notifications.length, 3)

  settingsHandler([
    { key: 'shiftJisEnabled', value: false },
    { key: 'lineBreakCount', value: 3 },
    { key: 'preserveLineBreaks', value: true },
  ])
  assert.deepEqual(registered.transform({ surface: 'narrative', content: 'あ\nい', attachmentCount: 0 }), {
    content: 'あ\n\n\nい',
  })
  assert.equal(notifications.length, 4)
})
