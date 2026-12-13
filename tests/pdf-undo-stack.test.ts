import { expect, it } from 'vitest'
import { PdfUndoStack } from '../src/renderer/src/lib/pdf-undo-stack'

it('LIFO：后压入的快照先弹出', () => {
  const stack = new PdfUndoStack<number>()
  stack.push(1)
  stack.push(2)
  stack.push(3)
  expect(stack.pop()).toBe(3)
  expect(stack.pop()).toBe(2)
  expect(stack.pop()).toBe(1)
})

it('空栈 pop 返回 undefined，不抛错', () => {
  const stack = new PdfUndoStack<number>()
  expect(stack.pop()).toBeUndefined()
  stack.push(1)
  expect(stack.pop()).toBe(1)
  expect(stack.pop()).toBeUndefined()
})

it('clear 清空全部快照并重置 size', () => {
  const stack = new PdfUndoStack<string>()
  stack.push('a')
  stack.push('b')
  expect(stack.size).toBe(2)
  stack.clear()
  expect(stack.size).toBe(0)
  expect(stack.pop()).toBeUndefined()
})

it('size 随 push/pop 正确计数', () => {
  const stack = new PdfUndoStack<string>()
  expect(stack.size).toBe(0)
  stack.push('a')
  expect(stack.size).toBe(1)
  stack.push('b')
  expect(stack.size).toBe(2)
  stack.pop()
  expect(stack.size).toBe(1)
  stack.pop()
  expect(stack.size).toBe(0)
})

it('保存的是快照引用本身，ArrayBuffer 副本互不污染', () => {
  const stack = new PdfUndoStack<ArrayBuffer>()
  const first = new Uint8Array([1, 2, 3]).buffer
  const second = first.slice(0)
  new Uint8Array(second)[0] = 9
  stack.push(first)
  stack.push(second)
  expect(Array.from(new Uint8Array(stack.pop()!))).toEqual([9, 2, 3])
  expect(Array.from(new Uint8Array(stack.pop()!))).toEqual([1, 2, 3])
})
