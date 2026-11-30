import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  activate,
  randomizeAscii,
  randomVisibleText,
  scrambleVisibleCharacters,
  shiftJisMojibake,
  transformComposerText,
} from '../client.js'

const defaults = { injectWhitespaceOnly: false, injectAttachmentsOnly: false, scramblePositions: false }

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
})
