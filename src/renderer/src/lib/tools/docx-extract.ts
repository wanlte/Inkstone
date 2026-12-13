/** A2：mammoth 提取。node（vitest）需要 { buffer }，浏览器（nodeIntegration=false）需要 { arrayBuffer } */
import mammoth from 'mammoth'

export async function docxToHtml(data: ArrayBuffer): Promise<string> {
  const options =
    typeof Buffer !== 'undefined'
      ? ({ buffer: Buffer.from(data) } as Parameters<typeof mammoth.convertToHtml>[0])
      : ({ arrayBuffer: data } as Parameters<typeof mammoth.convertToHtml>[0])
  const result = await mammoth.convertToHtml(options)
  return result.value
}
