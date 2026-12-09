import type { AiUsage } from '@shared/types'
import { usageText } from '../../lib/usage-format'

export function UsageLine({ usage }: { usage: AiUsage }): React.JSX.Element {
  return (
    <div className="ai-usage-line" title="按 DeepSeek 官方 USD 定价估算，缓存命中的输入 token 按更低价格计费">
      {usageText(usage)}
    </div>
  )
}
