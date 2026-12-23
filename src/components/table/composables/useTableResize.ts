import type { Ref } from 'vue'
import type { TableColumn, TableProps } from '../types'
import { computed, shallowRef, watch } from 'vue'
import { columnRuler } from '../context'
import { resolveColumns } from '../utils/columns'

export function useTableResize<Row extends object>(
  props: TableProps<Row>,
  guide: Readonly<Ref<HTMLElement | null>>,
  table: Readonly<Ref<HTMLTableElement | null>>,
  onResize: (width: number, oldWidth: number, column: TableColumn<Row>, event: PointerEvent | KeyboardEvent) => void,
) {
  const ruler = computed(() => columnRuler(props.columns[0]))
  const draft = shallowRef<Map<string, number>>()
  const lastResize = shallowRef<{ key: string, widths: Map<string, number>, leading?: number[] }>()
  const columns = computed(() => {
    const widths = draft.value ?? ruler.value?.widths.value
    if (!widths?.size)
      return resolveColumns(props.columns)
    // 其他标签页更新列宽时，丢弃上一次拖动临时固定的左侧宽度。
    const layout = lastResize.value?.widths === widths
      ? lastResize.value
      : undefined
    const resolved = resolveColumns(props.columns.map((column, index) => {
      const saved = canResize(column, index)
        ? widths.get(column.key)
        : undefined
      const width = saved === undefined
        ? layout?.leading?.[index]
        : clampWidth(column, saved)
      return width === undefined
        ? column
        : { ...column, width }
    }))
    // 原本铺满的表格在弹性列全部手调后仍需分配余量，显式全定宽表格保持原有行为。
    if (resolved.every(column => column.fixedWidth)) {
      const defaults = resolveColumns(props.columns)
      const flexible = resolved.filter((column, index) => !column.sticky && !defaults[index]!.fixedWidth)
      if (flexible.length) {
        const current = layout?.key
        const fill = flexible.find(column => !widths.has(column.key))
          ?? flexible.find(column => column.key !== current)
          ?? resolved.find(column => !column.sticky && column.key !== current && widths.has(column.key))
          ?? flexible[0]!
        if (widths.has(fill.key)) {
          fill.fixedWidth = false
        }
        else {
          // 右侧没有弹性列时，左侧补位列应能缩回原来的最小宽度。
          const index = resolved.indexOf(fill)
          resolved[index] = defaults[index]!
        }
      }
    }
    return resolved
  })
  let drag: { pointer: number, x: number, right: number, width: number, column: TableColumn<Row> } | undefined
  const preview = shallowRef<{ key: string, width: number }>()
  const editing = computed(() => !!draft.value)
  const available = computed(() => !!table.value && !props.loading && columns.value.some(canResize))

  watch([ruler, available], ([editor, enabled], _, onCleanup) => {
    if (!editor || !enabled)
      return
    editor.start = () => {
      // 手动列宽按列 key 保存，拖动时临时固定的左列宽度只对当前布局有效。
      const original = editor.widths.value
      draft.value = original
      const layout = lastResize.value
      editor.finish = (save) => {
        cancel()
        if (save && draft.value && draft.value !== original)
          editor.widths.value = draft.value
        if (!save)
          lastResize.value = layout
        draft.value = undefined
        editor.finish = undefined
      }
    }
    onCleanup(() => {
      editor.finish?.(false)
      editor.start = undefined
    })
  }, { immediate: true })

  function resetLayout() {
    lastResize.value = undefined
  }

  function clearWidth(key: string) {
    if (drag || !draft.value?.has(key))
      return false
    const next = new Map(draft.value)
    next.delete(key)
    draft.value = next
    return true
  }

  function canResize(column: TableColumn<Row>, index: number) {
    return !!ruler.value
      && (column.resizable ?? props.border)
      && (props.allowDragLastColumn !== false || index < props.columns.length - 1)
  }

  function isEndColumn(key: string) {
    const index = columns.value.findIndex(column => column.key === key)
    return index >= 0 && (index === columns.value.length - 1 || columns.value[index + 1]?.sticky === 'right')
  }

  function clampWidth(column: TableColumn<Row>, value: number) {
    return Math.max(column.minWidth ?? 30, Math.round(value))
  }

  function commit(column: TableColumn<Row>, width: number, previous: number, event: PointerEvent | KeyboardEvent) {
    if (!draft.value || width === previous)
      return
    // 普通边界由右侧弹性列消化变化。末端紧邻固定列时，保留左侧弹性以铺满容器。
    const cell = (event.currentTarget as HTMLElement).closest('td')!
    const next = new Map(draft.value).set(column.key, width)
    lastResize.value = {
      key: column.key,
      widths: next,
      leading: isEndColumn(column.key)
        ? undefined
        : Array.from(cell.closest('tr')!.cells).slice(0, cell.cellIndex).map(item => item.getBoundingClientRect().width),
    }
    draft.value = next
    onResize(width, previous, column, event)
  }

  function start(event: PointerEvent, column: TableColumn<Row>) {
    const handle = event.currentTarget as HTMLElement
    const cell = handle.parentElement
    const viewport = guide.value?.parentElement
    if (event.button !== 0 || drag || !draft.value || !cell || !viewport || !guide.value)
      return
    handle.setPointerCapture(event.pointerId)
    const bounds = cell.getBoundingClientRect()
    const frame = viewport.getBoundingClientRect()
    drag = {
      pointer: event.pointerId,
      x: event.clientX,
      right: bounds.right - frame.left,
      width: cell.offsetWidth,
      column,
    }
    guide.value.style.maxHeight = `${bounds.bottom - frame.top}px`
    guide.value.hidden = false
    move(event)
  }

  function move(event: PointerEvent) {
    if (!drag || drag.pointer !== event.pointerId || !guide.value)
      return
    // 拖动期间只移动参考线，避免弹性列重新分配空间导致手柄偏离指针。
    const next = clampWidth(drag.column, drag.width + event.clientX - drag.x)
    if (preview.value?.width !== next)
      preview.value = { key: drag.column.key, width: next }
    guide.value.style.transform = `translateX(${Math.round(drag.right + next - drag.width)}px)`
  }

  function finish(event: PointerEvent) {
    if (!drag || drag.pointer !== event.pointerId)
      return
    const { column, x, width } = drag
    cancel()
    commit(column, clampWidth(column, width + event.clientX - x), width, event)
  }

  function cancel() {
    drag = undefined
    preview.value = undefined
    if (guide.value)
      guide.value.hidden = true
  }

  function keydown(event: KeyboardEvent, column: TableColumn<Row>) {
    const cell = (event.currentTarget as HTMLElement).parentElement
    if (drag || !cell || !['ArrowLeft', 'ArrowRight'].includes(event.key))
      return
    event.preventDefault()
    const width = cell.offsetWidth
    const delta = event.key === 'ArrowLeft'
      ? -8
      : 8
    commit(column, clampWidth(column, width + delta), width, event)
  }

  return {
    columns,
    editing,
    preview,
    resetLayout,
    clearWidth,
    canResize,
    isEndColumn,
    start,
    move,
    finish,
    cancel,
    keydown,
  }
}
