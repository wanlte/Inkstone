/**
 * PDF 内容流文字定位与删除（纯函数，无 DOM / 无 pdf-lib 依赖）。
 *
 * 用于「真覆盖」改写：解析页面内容流，跟踪图形状态 / CTM / 文本矩阵，
 * 计算出每次文字绘制（Tj / TJ / ' / "）在页面用户空间中的包围盒；
 * 命中框选矩形的绘制指令会被移除，从而真正删除原文（而不是贴白块遮盖）。
 *
 * 字体宽度按平均字宽估算：简单字体约 0.5em / 字节，CID 双字节字形约 1em
 * （同样折算为 0.5em / 字节），只用于命中判定，不参与文字内容本身。
 */

export interface PdfRect {
  x: number
  y: number
  width: number
  height: number
}

export type PdfColor = { r: number; g: number; b: number }

export type PdfValue =
  | { kind: 'number'; n: number }
  | { kind: 'name'; name: string }
  | { kind: 'string'; bytes: string }
  | { kind: 'array'; items: PdfValue[] }
  | { kind: 'dict'; map: Record<string, PdfValue> }
  | { kind: 'bool'; b: boolean }
  | { kind: 'null' }

export interface ContentOp {
  op: string
  operands: PdfValue[]
  /** 在原始内容流字符串中的起止偏移（含操作符，不含前后空白） */
  start: number
  end: number
}

export interface RemovedSpan {
  /** 页面用户空间（左下原点）中的文字起点，可直接作为 drawText 的 x / y */
  originX: number
  originY: number
  /** 实际渲染字号（已乘以文本矩阵 / CTM 的缩放） */
  fontSize: number
  /** 文字旋转弧度（PDF 坐标系，逆时针为正） */
  rotation: number
  /** 原文字填充色（0..1） */
  color: PdfColor
  /** 估算的包围盒（页面用户空间） */
  bbox: PdfRect
}

export interface RemoveTextResult {
  content: string
  removed: RemovedSpan[]
}

type Token =
  | { kind: 'value'; value: PdfValue; start: number; end: number }
  | { kind: 'operator'; op: string; start: number; end: number }

type Matrix = [number, number, number, number, number, number]

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
const WHITE_CHARS = new Set([0, 9, 10, 12, 13, 32])
const DELIM_CHARS = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37])

const isWhite = (c: number): boolean => WHITE_CHARS.has(c)
const isDelim = (c: number): boolean => DELIM_CHARS.has(c)

class ContentScanner {
  private pos = 0

  constructor(private readonly s: string) {}

  private skipSpace(): void {
    const s = this.s
    while (this.pos < s.length) {
      const c = s.charCodeAt(this.pos)
      if (isWhite(c)) {
        this.pos += 1
        continue
      }
      if (c === 37) {
        // % 注释到行尾
        while (this.pos < s.length) {
          const ch = s.charCodeAt(this.pos)
          this.pos += 1
          if (ch === 10 || ch === 13) break
        }
        continue
      }
      break
    }
  }

  next(): Token | null {
    this.skipSpace()
    if (this.pos >= this.s.length) return null
    const s = this.s
    const start = this.pos
    const c = s.charCodeAt(this.pos)

    if (c === 40) {
      const bytes = this.readLiteralString()
      return { kind: 'value', value: { kind: 'string', bytes }, start, end: this.pos }
    }
    if (c === 60) {
      if (s.charCodeAt(this.pos + 1) === 60) {
        const map = this.readDict()
        return { kind: 'value', value: { kind: 'dict', map }, start, end: this.pos }
      }
      const bytes = this.readHexString()
      return { kind: 'value', value: { kind: 'string', bytes }, start, end: this.pos }
    }
    if (c === 91) {
      const items = this.readArray()
      return { kind: 'value', value: { kind: 'array', items }, start, end: this.pos }
    }
    if (c === 47) {
      const name = this.readName()
      return { kind: 'value', value: { kind: 'name', name }, start, end: this.pos }
    }
    if (c === 43 || c === 45 || c === 46 || (c >= 48 && c <= 57)) {
      const n = this.readNumber()
      return { kind: 'value', value: { kind: 'number', n }, start, end: this.pos }
    }
    if (c === 123 || c === 125) {
      this.pos += 1
      return { kind: 'operator', op: s[start], start, end: this.pos }
    }
    if (c === 93 || c === 62 || c === 41) {
      // 失配的闭合符号：跳过，避免死循环
      this.pos += 1
      return { kind: 'operator', op: s[start], start, end: this.pos }
    }

    // 普通 token：关键字或操作符
    this.pos += 1
    while (this.pos < s.length) {
      const d = s.charCodeAt(this.pos)
      if (isWhite(d) || isDelim(d)) break
      this.pos += 1
    }
    const word = s.slice(start, this.pos)
    if (word === 'true') return { kind: 'value', value: { kind: 'bool', b: true }, start, end: this.pos }
    if (word === 'false') return { kind: 'value', value: { kind: 'bool', b: false }, start, end: this.pos }
    if (word === 'null') return { kind: 'value', value: { kind: 'null' }, start, end: this.pos }
    if (word === 'BI') {
      const end = this.skipInlineImage()
      return { kind: 'operator', op: 'BI', start, end }
    }
    return { kind: 'operator', op: word, start, end: this.pos }
  }

  private readNumber(): number {
    const s = this.s
    const start = this.pos
    this.pos += 1
    while (this.pos < s.length) {
      const c = s.charCodeAt(this.pos)
      if ((c >= 48 && c <= 57) || c === 46 || c === 43 || c === 45) this.pos += 1
      else break
    }
    const n = Number(s.slice(start, this.pos))
    return Number.isFinite(n) ? n : 0
  }

  private readName(): string {
    const s = this.s
    this.pos += 1
    let out = ''
    while (this.pos < s.length) {
      const c = s.charCodeAt(this.pos)
      if (isWhite(c) || isDelim(c)) break
      if (c === 35) {
        const hex = s.slice(this.pos + 1, this.pos + 3)
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16))
          this.pos += 3
          continue
        }
      }
      out += s[this.pos]
      this.pos += 1
    }
    return out
  }

  private readLiteralString(): string {
    const s = this.s
    this.pos += 1
    let out = ''
    let depth = 1
    while (this.pos < s.length) {
      const c = s.charCodeAt(this.pos)
      if (c === 92) {
        // 反斜杠转义
        this.pos += 1
        if (this.pos >= s.length) break
        const d = s[this.pos]
        this.pos += 1
        if (d === 'n') out += '\n'
        else if (d === 'r') out += '\r'
        else if (d === 't') out += '\t'
        else if (d === 'b') out += '\b'
        else if (d === 'f') out += '\f'
        else if (d === '(' || d === ')' || d === '\\') out += d
        else if (d === '\r' || d === '\n') {
          if (d === '\r' && s[this.pos] === '\n') this.pos += 1
        } else if (d >= '0' && d <= '7') {
          let oct = d
          for (let k = 0; k < 2 && this.pos < s.length; k += 1) {
            const e = s[this.pos]
            if (e >= '0' && e <= '7') {
              oct += e
              this.pos += 1
            } else break
          }
          out += String.fromCharCode(parseInt(oct, 8) & 0xff)
        } else {
          out += d
        }
        continue
      }
      if (c === 40) {
        depth += 1
        out += '('
        this.pos += 1
        continue
      }
      if (c === 41) {
        depth -= 1
        this.pos += 1
        if (depth === 0) break
        out += ')'
        continue
      }
      if (c === 13) {
        out += '\n'
        this.pos += 1
        if (this.pos < s.length && s.charCodeAt(this.pos) === 10) this.pos += 1
        continue
      }
      if (c === 10) {
        out += '\n'
        this.pos += 1
        continue
      }
      out += s[this.pos]
      this.pos += 1
    }
    return out
  }

  private readHexString(): string {
    const s = this.s
    this.pos += 1
    let hex = ''
    while (this.pos < s.length) {
      const c = s[this.pos]
      if (c === '>') {
        this.pos += 1
        break
      }
      if (/[0-9a-fA-F]/.test(c)) hex += c
      this.pos += 1
    }
    if (hex.length % 2 === 1) hex += '0'
    let out = ''
    for (let i = 0; i < hex.length; i += 2) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16))
    }
    return out
  }

  private readArray(): PdfValue[] {
    const s = this.s
    this.pos += 1
    const items: PdfValue[] = []
    while (true) {
      this.skipSpace()
      if (this.pos >= s.length) break
      if (s.charCodeAt(this.pos) === 93) {
        this.pos += 1
        break
      }
      const tok = this.next()
      if (!tok) break
      if (tok.kind === 'value') items.push(tok.value)
    }
    return items
  }

  private readDict(): Record<string, PdfValue> {
    const s = this.s
    this.pos += 2
    const map: Record<string, PdfValue> = {}
    while (true) {
      this.skipSpace()
      if (this.pos >= s.length) break
      if (s.charCodeAt(this.pos) === 62 && s.charCodeAt(this.pos + 1) === 62) {
        this.pos += 2
        break
      }
      const keyTok = this.next()
      if (!keyTok) break
      if (keyTok.kind !== 'value' || keyTok.value.kind !== 'name') continue
      const valTok = this.next()
      if (!valTok) break
      if (valTok.kind === 'value') map[keyTok.value.name] = valTok.value
    }
    return map
  }

  /** 内联图片：BI ... ID <二进制> EI，二进制里可能出现任意字节，整体跳过并原样保留 */
  private skipInlineImage(): number {
    const s = this.s
    let id = -1
    for (let i = this.pos; i < s.length - 1; i += 1) {
      if (s[i] === 'I' && s[i + 1] === 'D') {
        const before = i === 0 ? 32 : s.charCodeAt(i - 1)
        const after = i + 2 >= s.length ? 32 : s.charCodeAt(i + 2)
        if (isWhite(before) && (isWhite(after) || isDelim(after))) {
          id = i
          break
        }
      }
    }
    const start = id >= 0 ? id + 2 : this.pos
    for (let i = start; i < s.length - 1; i += 1) {
      if (s[i] === 'E' && s[i + 1] === 'I') {
        const before = i === 0 ? 32 : s.charCodeAt(i - 1)
        const after = i + 2 >= s.length ? 32 : s.charCodeAt(i + 2)
        if (isWhite(before) && (isWhite(after) || isDelim(after))) return i + 2
      }
    }
    return s.length
  }
}

/** 解析内容流为操作序列（每个操作带着它在原串中的起止偏移，便于局部替换） */
export function parseContentOps(content: string): ContentOp[] {
  const scanner = new ContentScanner(content)
  const ops: ContentOp[] = []
  let operands: PdfValue[] = []
  let opStart = -1
  while (true) {
    const tok = scanner.next()
    if (!tok) break
    if (tok.kind === 'value') {
      if (operands.length === 0) opStart = tok.start
      operands.push(tok.value)
    } else {
      ops.push({
        op: tok.op,
        operands,
        start: operands.length > 0 ? opStart : tok.start,
        end: tok.end
      })
      operands = []
      opStart = -1
    }
  }
  return ops
}

/** 先应用 m1，再应用 m2（PDF 行向量矩阵约定） */
function mul(m1: Matrix, m2: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = m1
  const [a2, b2, c2, d2, e2, f2] = m2
  return [
    a2 * a1 + c2 * b1,
    b2 * a1 + d2 * b1,
    a2 * c1 + c2 * d1,
    b2 * c1 + d2 * d1,
    a2 * e1 + c2 * f1 + e2,
    b2 * e1 + d2 * f1 + f2
  ]
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
}

function translate(tx: number, ty: number): Matrix {
  return [1, 0, 0, 1, tx, ty]
}

function opNumber(op: ContentOp, index: number): number {
  const v = op.operands[index]
  return v && v.kind === 'number' ? v.n : 0
}

interface GraphicsState {
  ctm: Matrix
  fontSize: number
  leading: number
  hScale: number
  charSpace: number
  wordSpace: number
  rise: number
  color: PdfColor
}

function countSpaces(bytes: string): number {
  let n = 0
  for (let i = 0; i < bytes.length; i += 1) if (bytes.charCodeAt(i) === 32) n += 1
  return n
}

function textBBox(trm: Matrix, emWidth: number): PdfRect {
  const w = Math.max(emWidth, 0.1)
  const corners: Array<[number, number]> = [
    [0, -0.2],
    [w, -0.2],
    [w, 0.85],
    [0, 0.85]
  ]
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const [x, y] of corners) {
    const [px, py] = apply(trm, x, y)
    if (px < minX) minX = px
    if (px > maxX) maxX = px
    if (py < minY) minY = py
    if (py > maxY) maxY = py
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(maxX - minX, 0.1),
    height: Math.max(maxY - minY, 0.1)
  }
}

function overlapArea(a: PdfRect, b: PdfRect): number {
  const ix = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const iy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return ix > 0 && iy > 0 ? ix * iy : 0
}

function overlaps(span: PdfRect, rect: PdfRect): boolean {
  const inter = overlapArea(span, rect)
  if (inter <= 0) return false
  const spanArea = span.width * span.height
  const rectArea = rect.width * rect.height
  return inter / spanArea >= 0.15 || inter / rectArea >= 0.15
}

/**
 * 删除框选矩形内所有文字绘制指令，返回清理后的内容流与命中信息。
 * 未命中时原样返回 content（引用相同），调用方可据此决定是否回退到遮盖式写入。
 */
export function removeTextInRect(content: string, rect: PdfRect): RemoveTextResult {
  const ops = parseContentOps(content)
  const removed: RemovedSpan[] = []
  const replacements: Array<{ start: number; end: number; text: string }> = []

  let gs: GraphicsState = {
    ctm: IDENTITY,
    fontSize: 0,
    leading: 0,
    hScale: 1,
    charSpace: 0,
    wordSpace: 0,
    rise: 0,
    color: { r: 0, g: 0, b: 0 }
  }
  const stack: GraphicsState[] = []
  let tm: Matrix = IDENTITY
  let tlm: Matrix = IDENTITY

  const show = (op: ContentOp, kind: 'Tj' | 'TJ' | "'" | '"'): void => {
    let emWidth = 0
    let byteCount = 0
    let spaceCount = 0
    if (kind === 'TJ') {
      const arr = op.operands[0]
      if (arr && arr.kind === 'array') {
        for (const item of arr.items) {
          if (item.kind === 'string') {
            emWidth += item.bytes.length * 0.5
            byteCount += item.bytes.length
            spaceCount += countSpaces(item.bytes)
          } else if (item.kind === 'number') {
            emWidth += -item.n / 1000
          }
        }
      }
    } else {
      const str = kind === '"' ? op.operands[2] : op.operands[0]
      if (str && str.kind === 'string') {
        emWidth += str.bytes.length * 0.5
        byteCount += str.bytes.length
        spaceCount += countSpaces(str.bytes)
      }
    }

    const trm = mul(
      mul([gs.fontSize * gs.hScale, 0, 0, gs.fontSize, 0, gs.rise], tm),
      gs.ctm
    )
    const bbox = textBBox(trm, emWidth)
    if (overlaps(bbox, rect)) {
      const [originX, originY] = apply(trm, 0, 0)
      const mt = mul(tm, gs.ctm)
      const scale = Math.hypot(mt[0], mt[1]) || 1
      removed.push({
        originX,
        originY,
        fontSize: gs.fontSize * scale,
        rotation: Math.atan2(mt[1], mt[0]),
        color: { ...gs.color },
        bbox
      })
      // 删除绘制指令，但用等宽的 TJ 数字补偿文本推进，保证同一行后续文字不左移。
      // 单引号 / 双引号操作符隐含一次换行（T*）并设置字距，删除时一并保留。
      const parts: string[] = []
      if (kind === '"') {
        parts.push(`${gs.wordSpace.toFixed(3)} Tw`, `${gs.charSpace.toFixed(3)} Tc`)
      }
      if (kind === "'" || kind === '"') parts.push('T*')
      const extraEm =
        gs.fontSize > 0 ? (gs.charSpace * byteCount + gs.wordSpace * spaceCount) / gs.fontSize : 0
      const adjust = Math.round(-(emWidth + extraEm) * 1000)
      if (adjust !== 0) parts.push(`[${adjust}] TJ`)
      replacements.push({
        start: op.start,
        end: op.end,
        text: parts.join(' ')
      })
    }

    // 文本矩阵推进（无论是否删除都按原流推进，保证后续文字定位与原文一致）
    const advance =
      (emWidth * gs.fontSize + gs.charSpace * byteCount + gs.wordSpace * spaceCount) * gs.hScale
    tm = mul(translate(advance, 0), tm)
  }

  for (const op of ops) {
    switch (op.op) {
      case 'q':
        stack.push({ ...gs, ctm: [...gs.ctm] as Matrix, color: { ...gs.color } })
        break
      case 'Q':
        if (stack.length > 0) gs = stack.pop() as GraphicsState
        break
      case 'cm': {
        const m: Matrix = [
          opNumber(op, 0),
          opNumber(op, 1),
          opNumber(op, 2),
          opNumber(op, 3),
          opNumber(op, 4),
          opNumber(op, 5)
        ]
        gs.ctm = mul(m, gs.ctm)
        break
      }
      case 'BT':
        tm = IDENTITY
        tlm = IDENTITY
        break
      case 'Tm': {
        const m: Matrix = [
          opNumber(op, 0),
          opNumber(op, 1),
          opNumber(op, 2),
          opNumber(op, 3),
          opNumber(op, 4),
          opNumber(op, 5)
        ]
        tm = [...m] as Matrix
        tlm = tm
        break
      }
      case 'Td':
        tlm = mul(translate(opNumber(op, 0), opNumber(op, 1)), tlm)
        tm = tlm
        break
      case 'TD':
        gs.leading = -opNumber(op, 1)
        tlm = mul(translate(opNumber(op, 0), opNumber(op, 1)), tlm)
        tm = tlm
        break
      case 'T*':
        tlm = mul(translate(0, -gs.leading), tlm)
        tm = tlm
        break
      case 'TL':
        gs.leading = opNumber(op, 0)
        break
      case 'Tf':
        gs.fontSize = opNumber(op, 1)
        break
      case 'Tz':
        gs.hScale = opNumber(op, 0) / 100
        break
      case 'Tc':
        gs.charSpace = opNumber(op, 0)
        break
      case 'Tw':
        gs.wordSpace = opNumber(op, 0)
        break
      case 'Ts':
        gs.rise = opNumber(op, 0)
        break
      case 'g': {
        const v = opNumber(op, 0)
        gs.color = { r: v, g: v, b: v }
        break
      }
      case 'rg':
        gs.color = { r: opNumber(op, 0), g: opNumber(op, 1), b: opNumber(op, 2) }
        break
      case 'k': {
        const c = opNumber(op, 0)
        const m = opNumber(op, 1)
        const y = opNumber(op, 2)
        const k = opNumber(op, 3)
        gs.color = {
          r: (1 - c) * (1 - k),
          g: (1 - m) * (1 - k),
          b: (1 - y) * (1 - k)
        }
        break
      }
      case 'Tj':
        show(op, 'Tj')
        break
      case 'TJ':
        show(op, 'TJ')
        break
      case "'": {
        tlm = mul(translate(0, -gs.leading), tlm)
        tm = tlm
        show(op, "'")
        break
      }
      case '"': {
        gs.wordSpace = opNumber(op, 0)
        gs.charSpace = opNumber(op, 1)
        tlm = mul(translate(0, -gs.leading), tlm)
        tm = tlm
        show(op, '"')
        break
      }
      default:
        break
    }
  }

  if (removed.length === 0) return { content, removed }

  replacements.sort((a, b) => a.start - b.start)
  let out = ''
  let cursor = 0
  for (const r of replacements) {
    if (r.start < cursor) continue
    out += content.slice(cursor, r.start)
    if (r.text) out += `${r.text} `
    cursor = r.end
  }
  out += content.slice(cursor)
  return { content: out, removed }
}
