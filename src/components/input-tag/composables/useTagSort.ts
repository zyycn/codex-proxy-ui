import type { SortableEvent } from 'sortablejs'
import type { Ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'
import { useSortableList } from '../../../shared/composables/useSortableList'

interface TagSortOptions {
  list: Readonly<Ref<HTMLElement | null>>
  panel: Readonly<Ref<HTMLElement | null>>
  model: Readonly<Ref<string[]>>
  visible: () => number
  enabled: () => boolean
  expandable: () => boolean
  expand: () => void
  reorder: (items: string[], from: number, to: number) => void
}

export function useTagSort(options: TagSortOptions) {
  const { list, panel, model, visible, enabled, expandable, expand, reorder } = options
  const source = shallowRef<number>()
  const target = shallowRef<number>()
  const dragging = computed(() => source.value !== undefined)
  const root = computed(() => dragging.value ? list.value?.ownerDocument : undefined)
  let pending: (() => void) | undefined

  function reset() {
    source.value = undefined
    target.value = undefined
    pending = undefined
  }

  function destination(event: Event) {
    const point = 'changedTouches' in event
      ? (event as TouchEvent).changedTouches[0]
      : event as MouseEvent
    if (!point || source.value === undefined)
      return
    const element = root.value?.elementFromPoint(point.clientX, point.clientY)?.closest<HTMLElement>('[data-tag-index]')
    const other = source.value < visible()
      ? panel.value
      : list.value
    if (element && element.parentElement === other)
      return Number(element.dataset.tagIndex)
  }

  useEventListener(root, [
    'dragenter',
    'dragover',
    'pointermove',
    'touchmove',
  ], (event) => {
    target.value = destination(event)
  }, { capture: true, passive: true })
  watch([enabled, model, visible], reset)

  // 两个列表各自交给 Sortable 做让位动画。跨区时只交换命中的两项，不跨容器搬动 DOM。
  function start(event: SortableEvent) {
    if (!expandable())
      return
    source.value = Number(event.item.dataset.tagIndex)
    expand()
  }

  // Sortable 在 end 事件上提供原始松手事件，取消拖动时没有有效落点。
  function end(event: SortableEvent & { originalEvent?: Event }) {
    const from = source.value
    const release = event.originalEvent
    if (from !== undefined && release && [
      'drop',
      'mouseup',
      'pointerup',
      'touchend',
    ].includes(release.type)) {
      const to = destination(release)
      if (to !== undefined) {
        const tags = [...model.value]
        tags[from] = model.value[to]!
        tags[to] = model.value[from]!
        reorder(tags, from, to)
      }
      else {
        pending?.()
      }
    }
    reset()
  }

  // 拖出列表前可能已经经过其他标签，等落点确定后只提交一次。
  function onReorder(tags: string[], from: number, to: number) {
    if (dragging.value)
      pending = () => reorder(tags, from, to)
    else
      reorder(tags, from, to)
  }

  const shared = { ghostClass: 'opacity-40', onStart: start, onEnd: end }
  const { sortable, move } = useSortableList(() => enabled() && (visible() > 1 || expandable())
    ? list.value
    : null, () => model.value, {
    ...shared,
    draggable: '[data-input-tag]',
    filter: 'button,input',
    preventOnFilter: false,
    onMove: event => event.related.hasAttribute('data-input-tag'),
    onReorder,
  })
  const { sortable: panelSortable } = useSortableList(() => enabled()
    ? panel.value
    : null, () => model.value.slice(visible()), {
    ...shared,
    handle: '[data-tag-handle]',
    direction: 'vertical',
    onReorder(_, from, to) {
      move(visible() + from, visible() + to)
    },
  })
  return {
    sortable,
    panelSortable,
    move,
    dragging,
    source,
    target,
  }
}
