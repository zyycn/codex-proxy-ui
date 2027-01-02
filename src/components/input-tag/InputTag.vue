<script setup lang="ts">
import type { ComponentSize } from '../../shared/types'
import { X } from '@lucide/vue'
import { computed, nextTick, shallowRef, useAttrs, useTemplateRef } from 'vue'
import { useLocale } from '../../locale/context'
import TagOverflow from '../../shared/components/TagOverflow.vue'
import { useComponentSize } from '../../shared/composables/useComponentSize'
import { useFormDisabled } from '../../shared/composables/useFormDisabled'
import { useFormField } from '../../shared/composables/useFormField'
import { useNamespace } from '../../shared/composables/useNamespace'
import { clearButtonClass, getInputClasses, inputPlaceholderClass, inputTagClass } from '../../shared/styles/input'
import { isComposingKey } from '../../shared/utils/keyboard'
import Tag from '../tag/Tag.vue'
import Tooltip from '../tooltip/Tooltip.vue'
import { useTagFit } from './composables/useTagFit'
import { useTagSort } from './composables/useTagSort'
import { useTagSwap } from './composables/useTagSwap'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  size?: ComponentSize
  validateEvent?: boolean
  placeholder?: string
  max?: number
  disabled?: boolean
  readonly?: boolean
  clearable?: boolean
  collapseTags?: boolean
  collapseTagsTooltip?: boolean
  maxCollapseTags?: number
  draggable?: boolean
  trigger?: 'Enter' | 'Space'
  saveOnBlur?: boolean
}>(), {
  validateEvent: true,
  disabled: undefined,
  saveOnBlur: true,
  trigger: 'Enter',
})
const emit = defineEmits<{
  change: [tags: string[]]
  addTag: [tag: string]
  removeTag: [tag: string, index: number]
  dragTag: [oldIndex: number, newIndex: number, position: 'before' | 'after']
  clear: []
  focus: [event: FocusEvent]
  blur: [event: FocusEvent]
}>()
defineSlots<{ prefix?: () => unknown, suffix?: () => unknown }>()
const ns = useNamespace('input-tag')
const componentSize = useComponentSize(() => props.size)
const disabled = useFormDisabled(props)

const model = defineModel<string[]>({
  default: () => [],
})
const locale = useLocale()
const { controlId, invalid, describedBy, required, ariaRequired, rootAttrs, controlAttrs, validate } = useFormField(useAttrs(), () => props.validateEvent)
const input = useTemplateRef<HTMLInputElement>('input')
const draft = shallowRef('')
const editable = computed(() => !disabled.value && !props.readonly)
const full = computed(() => props.max !== undefined && model.value.length >= props.max)

const tagSize = computed(() => componentSize.value === 'small'
  ? 'small'
  : 'default')
const list = useTemplateRef<HTMLElement>('list')
const overflow = useTemplateRef<{ show: () => void, open: boolean, updatePosition: () => void }>('overflow')
const overflowList = useTemplateRef<HTMLElement>('overflowList')
const samples = useTemplateRef<HTMLElement>('samples')
const candidates = computed(() => props.collapseTags
  ? model.value.slice(0, Math.max(1, props.maxCollapseTags ?? model.value.length))
  : [])
const fit = useTagFit(list, samples, candidates, () => model.value.length)
// 没有完整标签能放下时，保留首项并截断文字，余下项才计入 +N。
const truncateFirst = computed(() => candidates.value.length > 0 && fit.value === 0)
const visible = computed(() => props.collapseTags
  ? candidates.value.slice(0, Math.max(1, fit.value))
  : model.value)
// 松手时让位动画可能还在进行。按标签和同名出现次序复用节点，避免位移动画换到其他标签上。
const dragKeys = computed(() => {
  const counts = new Map<string, number>()
  return model.value.map((label) => {
    const count = (counts.get(label) ?? 0) + 1
    counts.set(label, count)
    return `${count}:${label}`
  })
})
const hidden = computed(() => model.value.slice(visible.value.length).map((label, i) => ({ label, value: visible.value.length + i })))
const canDrag = computed(() => props.draggable && editable.value && model.value.length > 1)
const { sortable, panelSortable, move, dragging, source, target } = useTagSort({
  list,
  panel: overflowList,
  model,
  visible: () => visible.value.length,
  enabled: () => canDrag.value,
  expandable: () => Boolean(props.collapseTagsTooltip && hidden.value.length),
  expand: () => overflow.value?.show(),
  reorder(tags, oldIndex, newIndex) {
    update(tags)
    void nextTick(() => emit('dragTag', oldIndex, newIndex, oldIndex < newIndex
      ? 'after'
      : 'before'))
  },
})

const layer = useTemplateRef<HTMLElement>('layer')
const { moving, zIndex, labelAt, dragClass } = useTagSwap({
  list,
  layer,
  source,
  target,
  model,
  updatePosition: () => overflow.value?.updatePosition(),
})

async function moveInPanel(index: number, offset: -1 | 1) {
  const to = index + offset
  if (!canDrag.value || to < 0 || to >= model.value.length)
    return
  move(index, to)
  await nextTick()
  const handle = overflowList.value?.children[Math.max(0, to - visible.value.length)]?.querySelector<HTMLButtonElement>('[data-tag-handle]')
  if (handle)
    handle.focus()
  else
    focus()
}

function focus() {
  input.value?.focus()
}

function focusFromSurface(event: MouseEvent) {
  if (event.target === event.currentTarget || event.target === list.value) {
    event.preventDefault()
    focus()
  }
}

function update(tags: string[]) {
  model.value = tags
  emit('change', tags)
  void validate('change')
}

function commit() {
  const tag = draft.value.trim()
  if (!editable.value || full.value || !tag)
    return
  update([...model.value, tag])
  draft.value = ''
  emit('addTag', tag)
}

function remove(index: number, restoreFocus = true) {
  const tag = model.value[index]
  if (!editable.value || tag === undefined)
    return
  if (restoreFocus)
    focus()
  update(model.value.filter((_, i) => i !== index))
  emit('removeTag', tag, index)
}

function clear() {
  if (!editable.value)
    return
  focus()
  draft.value = ''
  update([])
  emit('clear')
}

function handleKeydown(event: KeyboardEvent) {
  // 部分输入法先结束组合再派发确认键，此时 keyCode 仍为 229
  if (!editable.value || isComposingKey(event))
    return
  if (event.key === (props.trigger === 'Space'
    ? ' '
    : 'Enter')) {
    event.preventDefault()
    event.stopPropagation()
    commit()
  }
  else if (event.key === 'Backspace' && !draft.value && model.value.length) {
    event.preventDefault()
    remove(model.value.length - 1)
  }
}

function handleFocus(event: FocusEvent) {
  // 删除和清空按钮也属于控件，内部切换焦点不提交草稿
  if (event.relatedTarget instanceof Node && (event.currentTarget as HTMLElement).contains(event.relatedTarget))
    return
  if (event.type === 'focusin') {
    emit('focus', event)
    return
  }
  if (props.saveOnBlur)
    commit()
  draft.value = ''
  emit('blur', event)
  void validate('blur')
}

defineExpose({ focus, commit, clear })
</script>

<template>
  <!-- eslint-disable-next-line vue-a11y/no-static-element-interactions -- 点击控件留白将焦点交给原生输入框，键盘直接访问输入框 -->
  <div
    :class="[
      ns.b(), ns.m(componentSize), ns.is('disabled', disabled), ns.is('invalid', invalid),
      ns.is('readonly', readonly), ns.is('full', full),
      getInputClasses(componentSize, disabled, invalid, { inset: model.length && !$slots.prefix ? 'item' : 'text', trailing: Boolean(clearable && editable && (model.length || draft)) }),
    ]"
    v-bind="rootAttrs"
    class="group/input"
    @mousedown="focusFromSurface"
    @focusin="handleFocus"
    @focusout="handleFocus"
  >
    <span v-if="$slots.prefix" :class="ns.e('prefix')"><slot name="prefix" /></span>
    <div ref="list" :class="[ns.e('list'), collapseTags && !truncateFirst ? 'flex-nowrap' : 'flex-wrap']">
      <Tag
        v-for="(tag, index) in visible"
        :key="draggable ? dragKeys[index] : index"
        data-input-tag
        :data-tag-index="index"
        :class="[
          ns.e('tag'), inputTagClass,
          collapseTags && (truncateFirst ? 'flex-[1_1_3.75rem]' : !dragging && 'shrink-0 whitespace-nowrap'),
          dragClass(index),
          sortable && 'cursor-grab select-none active:cursor-grabbing',
        ]"
        :size="tagSize"
        :closable="editable"
        :disabled="disabled"
        @close="remove(index)"
      >
        <Tooltip v-if="truncateFirst && collapseTagsTooltip && !disabled && !dragging" :disabled="overflow?.open" :content="tag" :trigger="['hover', 'focus']">
          <span tabindex="0" class="block truncate">{{ tag }}</span>
        </Tooltip>
        <span v-else-if="truncateFirst || dragging" class="block truncate">{{ labelAt(index, tag) }}</span>
        <template v-else>
          {{ tag }}
        </template>
      </Tag>
      <TagOverflow
        v-if="hidden.length"
        ref="overflow"
        :items="hidden"
        :size="tagSize"
        :tooltip="collapseTagsTooltip"
        :trigger="dragging ? 'click' : undefined"
        :disabled="disabled"
        :readonly="readonly"
        :teleported="false"
        :more-label="locale.input.moreTags?.(hidden.length) ?? locale.select.more(hidden.length)"
        :panel-label="locale.input.remainingTags ?? locale.select.remaining"
        @remove="remove($event, false)"
        @focus-control="focus"
      >
        <template v-if="canDrag" #default="{ remove: removeFromPanel }">
          <div ref="overflowList" class="flex flex-col gap-1">
            <Tag
              v-for="{ label: tag, value: index } in hidden"
              :key="dragKeys[index]"
              :data-tag-index="index"
              :class="[ns.e('tag'), inputTagClass, dragClass(index)]"
              class="w-full"
              :size="tagSize"
              closable
              @close="removeFromPanel(index, $event)"
            >
              <button
                type="button"
                data-tag-handle
                aria-keyshortcuts="ArrowUp ArrowDown"
                class="block w-full touch-none rounded-z border-0 bg-transparent p-0 text-left text-inherit select-none focus-visible:ring-2 focus-visible:ring-z-control-outline"
                :class="panelSortable && 'cursor-grab active:cursor-grabbing'"
                @keydown.up.stop.prevent="moveInPanel(index, -1)"
                @keydown.down.stop.prevent="moveInPanel(index, 1)"
              >
                <span class="block max-w-56 wrap-anywhere">{{ labelAt(index, tag) }}</span>
              </button>
            </Tag>
          </div>
        </template>
      </TagOverflow>
      <input
        v-bind="controlAttrs"
        :id="controlId"
        ref="input"
        v-model="draft"
        type="text"
        :class="[ns.e('field'), inputPlaceholderClass, truncateFirst && 'max-w-[5ch] basis-[1ch]']"
        :disabled="disabled"
        :readonly="readonly || full"
        :required="required && !model.length"
        :aria-required="ariaRequired"
        :aria-invalid="invalid || undefined"
        :aria-describedby="describedBy"
        :placeholder="model.length ? undefined : placeholder"
        @keydown="handleKeydown"
      >
    </div>
    <!-- 限制测量区的布局范围，不让隐藏标签撑宽页面或参与键盘交互。 -->
    <div v-if="collapseTags && model.length" inert aria-hidden="true" class="pointer-events-none invisible absolute size-0 overflow-hidden">
      <div ref="samples" class="flex w-max items-center whitespace-nowrap">
        <div class="flex w-max">
          <Tag v-for="(tag, index) in candidates" :key="index" :size="tagSize" :closable="editable" :disabled="disabled">
            {{ tag }}
          </Tag>
        </div>
        <div class="flex w-max tabular-nums">
          <Tag v-for="digits in String(model.length).length" :key="digits" :size="tagSize">
            +{{ '0'.repeat(digits) }}
          </Tag>
        </div>
        <span class="w-[5ch]" />
      </div>
    </div>
    <Teleport v-if="moving" to="body">
      <div ref="layer" inert aria-hidden="true" class="pointer-events-none fixed inset-0" :style="{ zIndex }">
        <Tag :size="tagSize" :class="inputTagClass" class="absolute top-0 left-0" closable>
          <span :class="moving.index < visible.length ? 'block truncate' : 'block max-w-56 wrap-anywhere'">{{ moving.label }}</span>
        </Tag>
      </div>
    </Teleport>
    <span v-if="$slots.suffix" :class="ns.e('suffix')"><slot name="suffix" /></span>
    <button
      v-if="clearable && editable && (model.length || draft)"
      type="button"
      :class="[ns.e('clear'), clearButtonClass]"
      :aria-label="locale.input.clear"
      @mousedown.prevent
      @click="clear"
    >
      <X :size="14" />
    </button>
  </div>
</template>
