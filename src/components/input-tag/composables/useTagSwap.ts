import type { Ref } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'
import { computed, nextTick, shallowRef, watch } from 'vue'
import { useZIndex } from '../../../shared/composables/useZIndex'
import { baseMotion } from '../../../shared/utils/motion'

type ElementRef = Readonly<Ref<HTMLElement | null>>
type IndexRef = Readonly<Ref<number | undefined>>

interface TagSwapOptions {
  list: ElementRef
  layer: ElementRef
  source: IndexRef
  target: IndexRef
  model: Readonly<Ref<string[]>>
  updatePosition: () => void
}

export function useTagSwap({ list, layer, source, target, model, updatePosition }: TagSwapOptions) {
  const reducedMotion = usePreferredReducedMotion()
  const swap = computed(() => {
    const from = source.value
    const to = target.value
    if (from !== undefined && to !== undefined) {
      return {
        from,
        to,
        dragged: model.value[from]!,
        displaced: model.value[to]!,
      }
    }
  })
  const moving = shallowRef<{ index: number, origin: number, label: string, start: DOMRect }>()
  const zIndex = useZIndex(() => !!moving.value)
  const slot = (index: number) => list.value?.querySelector<HTMLElement>(`[data-tag-index="${index}"]`)

  // 进入或离开落点时立即交换显示内容，保持实际下标与绑定数组不变，松手才提交。
  function labelAt(index: number, label: string) {
    const pair = swap.value
    if (pair?.from === index)
      return pair.displaced
    if (pair?.to === index)
      return pair.dragged
    return label
  }

  function dragClass(index: number) {
    if (moving.value?.index === index)
      return 'opacity-0!'
    if ((target.value ?? source.value) === index)
      return 'opacity-40!'
    if (source.value === index)
      return 'opacity-100!'
  }

  watch(swap, (next, previous) => {
    const pair = next ?? previous
    if (!pair || reducedMotion.value === 'reduce')
      return
    // 松手时已提交交换，未结束的动画继续播放。
    if (!next && source.value === undefined && model.value[pair.from] === pair.displaced)
      return
    const origin = moving.value?.label === pair.displaced
      ? layer.value?.firstElementChild
      : slot(next ? pair.to : pair.from)
    moving.value = origin
      ? {
          index: next ? pair.from : pair.to,
          origin: next ? pair.to : pair.from,
          label: pair.displaced,
          start: origin.getBoundingClientRect(),
        }
      : undefined
  })

  // 浮层有滚动裁剪。跨区只平移让位的标签，从第一帧就使用落点的排版。
  watch(moving, async (item, _, onCleanup) => {
    if (!item)
      return
    // 换字会改变 +N 的位置和浮层宽度，在本帧布局完成后再测落点。
    updatePosition()
    await nextTick()
    if (moving.value !== item)
      return
    const surface = layer.value
    const tag = surface?.firstElementChild
    const end = slot(item.index)?.getBoundingClientRect()
    if (!surface || !(tag instanceof HTMLElement) || !end) {
      moving.value = undefined
      return
    }
    // 原位置已经显示新内容，让位标签只在滑出原位置的部分可见。
    const origin = slot(item.origin)?.getBoundingClientRect()
    surface.style.clipPath = 'none'
    if (origin && end.top >= origin.bottom)
      surface.style.clipPath = `inset(${origin.bottom}px 0 0)`
    else if (origin && end.bottom <= origin.top)
      surface.style.clipPath = `inset(0 0 calc(100% - ${origin.top}px))`
    tag.style.width = `${end.width}px`
    tag.style.height = `${end.height}px`
    const translate = (rect: DOMRect) => `translate(${rect.left}px, ${rect.top}px)`
    const slide = tag.animate({
      transform: [
        translate(item.start),
        translate(end),
      ],
    }, { ...baseMotion, fill: 'both' })
    slide.startTime = tag.ownerDocument.timeline.currentTime
    slide.onfinish = () => {
      if (moving.value === item)
        moving.value = undefined
    }
    onCleanup(() => slide.cancel())
  }, { flush: 'post' })

  return { moving, zIndex, labelAt, dragClass }
}
