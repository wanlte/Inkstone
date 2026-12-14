import { useEffect, useState } from 'react'
import type { VaultEvent } from '@shared/vault-events'
import { useDocStore } from '../../stores/docStore'
import { usePluginStore } from '../../stores/pluginStore'
import { UsageLine } from '../ai/UsageLine'

const EVENT_TYPE_LABELS: Record<VaultEvent['type'], string> = {
  chat: '问答',
  retrieve: '检索',
  plugin: '插件',
  import: '导入',
  reuse: '复用'
}

function formatTime(at: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return at
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

interface PluginDrawerProps {
  onClose: () => void
  onCreate: () => void
}

export function PluginDrawer({ onClose, onCreate }: PluginDrawerProps): React.JSX.Element {
  const plugins = usePluginStore((s) => s.plugins)
  const events = usePluginStore((s) => s.events)
  const eventSource = usePluginStore((s) => s.eventSource)
  const loading = usePluginStore((s) => s.loading)
  const eventsLoading = usePluginStore((s) => s.eventsLoading)
  const error = usePluginStore((s) => s.error)
  const [tab, setTab] = useState<'plugins' | 'events'>('plugins')
  const [expanded, setExpanded] = useState<number | null>(null)

  useEffect(() => {
    void usePluginStore.getState().load()
    void usePluginStore.getState().loadEvents()
  }, [])

  const confirmUninstall = (name: string, slug: string): void => {
    if (window.confirm(`将插件「${name}」移入 plugins/.disabled？文件不会被删除，可手动恢复。`)) {
      void usePluginStore.getState().uninstall(slug)
    }
  }

  return (
    <div className="chat-plugin-drawer">
      <div className="chat-plugin-drawer-head">
        <div className="chat-drawer-tabs">
          <button className={tab === 'plugins' ? 'active' : ''} onClick={() => setTab('plugins')}>
            插件
          </button>
          <button
            className={tab === 'events' ? 'active' : ''}
            onClick={() => {
              setTab('events')
              setExpanded(null)
              void usePluginStore.getState().loadEvents()
            }}
          >
            事件
          </button>
        </div>
        <span className="spacer" />
        <button className="chat-session-close" onClick={onClose}>
          收起
        </button>
      </div>

      {error && (
        <div className="chat-page-error" onClick={() => usePluginStore.getState().clearError()}>
          {error}（点击关闭）
        </div>
      )}

      {tab === 'plugins' ? (
        <div className="chat-plugin-drawer-body">
          <table className="plugin-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>介绍</th>
                <th>触发词</th>
                <th>启用</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {plugins.map((plugin) => (
                <tr key={plugin.slug} className={plugin.valid ? '' : 'invalid'}>
                  <td>
                    <div className="plugin-name">
                      {plugin.name}
                      {plugin.builtin && <span className="plugin-tag">内置</span>}
                      {plugin.kind === 'capability' && <span className="plugin-tag">能力</span>}
                    </div>
                    {!plugin.valid && (
                      <div className="plugin-invalid-hint">无效：{plugin.errors.join('；')}</div>
                    )}
                  </td>
                  <td>{plugin.intro || '—'}</td>
                  <td>{plugin.triggers.length > 0 ? plugin.triggers.join('、') : '—'}</td>
                  <td>
                    <input
                      type="checkbox"
                      checked={plugin.enabled}
                      disabled={plugin.slug === 'qa'}
                      title={plugin.slug === 'qa' ? '默认问答插件常开，不可停用' : '启用或停用该插件'}
                      onChange={(event) =>
                        void usePluginStore.getState().toggle(plugin.slug, event.target.checked)
                      }
                    />
                  </td>
                  <td>
                    {!plugin.builtin && (
                      <button
                        className="chip-btn"
                        onClick={() => confirmUninstall(plugin.name, plugin.slug)}
                      >
                        卸载
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && <div className="op-hint">正在加载插件…</div>}
          <div className="chat-plugin-drawer-foot">
            <button className="ai-page-btn" onClick={onCreate}>
              新建插件
            </button>
            <span className="op-hint">
              插件定义存放在知识库 plugins/&lt;名称&gt;/plugin.md，启用状态保存在本机配置。
            </span>
          </div>
        </div>
      ) : (
        <div className="chat-plugin-drawer-body">
          <div className="plugin-event-filters">
            <span className="op-hint">
              {eventSource ? `仅显示来源包含「${eventSource}」的事件` : '最近 100 条事件，只追加不修改'}
            </span>
            {eventSource && (
              <button
                className="chip-btn"
                onClick={() => void usePluginStore.getState().setEventSource(null)}
              >
                清除来源过滤
              </button>
            )}
            <span className="spacer" />
            <button className="chip-btn" onClick={() => void usePluginStore.getState().loadEvents()}>
              刷新
            </button>
          </div>
          {eventsLoading && <div className="op-hint">正在读取事件…</div>}
          {!eventsLoading && events.length === 0 && (
            <div className="op-hint">还没有事件记录。完成一次问答、导入或复用后会出现在这里。</div>
          )}
          <div className="plugin-event-list">
            {events.map((event, index) => (
              <div key={`${event.at}-${index}`} className="plugin-event">
                <button
                  className="plugin-event-head"
                  onClick={() => setExpanded(expanded === index ? null : index)}
                >
                  <span className={`plugin-event-type ${event.type}`}>
                    {EVENT_TYPE_LABELS[event.type]}
                  </span>
                  {event.plugin && <span className="plugin-event-plugin">{event.plugin}</span>}
                  <span className="plugin-event-summary">{event.input || event.output}</span>
                  <span className="plugin-event-time">{formatTime(event.at)}</span>
                </button>
                {expanded === index && (
                  <div className="plugin-event-detail">
                    <div>
                      <strong>输入</strong>
                      <pre>{event.input || '（空）'}</pre>
                    </div>
                    <div>
                      <strong>输出</strong>
                      <pre>{event.output || '（空）'}</pre>
                    </div>
                    {event.sources.length > 0 && (
                      <div className="ai-sources">
                        {event.sources.map((rel) => (
                          <button
                            key={rel}
                            className="ai-source-chip"
                            title={rel}
                            onClick={() => void useDocStore.getState().openFile(rel)}
                          >
                            {rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')}
                          </button>
                        ))}
                      </div>
                    )}
                    {event.sources.length > 0 && (
                      <button
                        className="chip-btn"
                        onClick={() =>
                          void usePluginStore.getState().setEventSource(event.sources[0])
                        }
                      >
                        按来源「{event.sources[0]}」过滤
                      </button>
                    )}
                    {event.usage && <UsageLine usage={event.usage} />}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
