import { useDocStore } from '../../stores/docStore'
import type { DocKind } from '@shared/file-kind'
import { PdfViewer } from './PdfViewer'
import { WordViewer } from './WordViewer'
import { PptViewer } from './PptViewer'

interface Props {
  kind: DocKind
}

/** 只读文档查看器：从 docStore 取二进制数据，按类型分发 */
export function DocumentViewer({ kind }: Props): React.JSX.Element {
  const data = useDocStore((s) => s.binaryData)
  const rev = useDocStore((s) => s.binaryRev)
  const path = useDocStore((s) => s.path)

  if (!data || !path) {
    return (
      <div className="doc-viewer">
        <div className="doc-empty">请选择左侧的 PDF、Word 或 PPT 文档</div>
      </div>
    )
  }

  // key 包含 rev：文件被外部改动后强制各查看器重新解析
  const docKey = `${path}#${rev}`

  if (kind === 'pdf') return <PdfViewer key={docKey} data={data} docKey={docKey} />
  if (kind === 'word') return <WordViewer key={docKey} data={data} docKey={docKey} />
  if (kind === 'ppt') return <PptViewer key={docKey} data={data} docKey={docKey} />
  return <div className="doc-error">未知的文档类型</div>
}
