export interface TextCounts {
  chars: number
  words: number
}

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/
const WORD_RUN = /[A-Za-z0-9_'-]+/g

export function countText(text: string): TextCounts {
  let chars = 0
  for (const char of text) {
    if (!/\s/.test(char)) chars += 1
  }

  let words = 0
  for (const char of text) {
    if (CJK.test(char)) words += 1
  }
  const latin = text.match(WORD_RUN)
  if (latin) words += latin.length

  return { chars, words }
}
