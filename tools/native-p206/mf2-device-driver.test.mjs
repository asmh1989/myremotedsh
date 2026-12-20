import test from 'node:test'
import assert from 'node:assert/strict'
import {
  centerOf, findButton, findClickableRows, nodeText, parseBounds, summarizeUi, uiHasText,
} from './mf2-device-driver.mjs'

const node = (type, text, bounds, extra = {}, children = []) => ({
  attributes: { type, text, bounds, clickable: 'false', enabled: 'true', checked: 'false', ...extra },
  children,
})

test('bounds, node text and button lookup use the UI dump shape', () => {
  const button = node('Button', '', '[1046,1862][1272,2006]', { enabled: 'false' }, [
    node('Text', '待确认', '[1091,1908][1227,1961]'),
  ])
  assert.deepEqual(parseBounds('[1046,1862][1272,2006]'), { left: 1046, top: 1862, right: 1272, bottom: 2006 })
  assert.deepEqual(centerOf(button), { x: 1159, y: 1934 })
  assert.equal(nodeText(button), '待确认')
  assert.equal(findButton({ children: [button] }, '待确认', { exact: true }).length, 1)
  assert.equal(findButton({ children: [button] }, '发送', { exact: true }).length, 0)
  assert.equal(uiHasText({ children: [node('Text', '已回读确认：消息已受理（未重复发送）。', '[0,0][10,10]')] }, '已回读确认'), true)
})

test('a clickable session Row is not confused with its non-clickable inner Row', () => {
  const inner = node('Row', '更新 12-20 17:29 · session-abc', '[126,1750][1164,1789]')
  const outer = node('Row', '', '[87,1653][1233,1822]', { clickable: 'true' }, [inner])
  const root = { children: [outer] }
  assert.equal(findClickableRows(root, 'session-abc').length, 1)
  assert.equal(findClickableRows(root, 'session-abc')[0], outer)
})

test('summary keeps TextArea, save Toggle, event header and button state', () => {
  const root = { children: [
    node('Text', '事件 19 · 用户 20 · 助手 20 · 工具 6 · 隐藏 144', '[48,430][1045,469]'),
    node('TextArea', 'MF2-AUTO marker', '[48,1862][1067,2006]'),
    node('Toggle', '', '[1122,2038][1242,2110]', { checked: 'true' }),
    node('Button', '', '[1091,1862][1272,2006]', { enabled: 'true' }, [node('Text', '发送', '[0,0][10,10]')]),
  ] }
  const summary = summarizeUi(root)
  assert.equal(summary.textArea, 'MF2-AUTO marker')
  assert.equal(summary.textAreaEnabled, 'true')
  assert.equal(summary.saveChecked, 'true')
  assert.deepEqual(summary.eventHeaders, ['事件 19 · 用户 20 · 助手 20 · 工具 6 · 隐藏 144'])
  assert.deepEqual(summary.buttons.map((b) => [b.text, b.enabled]), [['发送', 'true']])
})
