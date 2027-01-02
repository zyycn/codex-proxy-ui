import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { applyTheme, createTheme } from '../../../theme'
import { compositeOnBackground, contrastRatio } from '../../../theme/core/color'
import InputTag from '../InputTag.vue'
import '../../../styles/index.css'

it('首项放不下时截断显示，只折叠后续标签，放宽后恢复完整列表', async () => {
  const first = 'A long first prompt that cannot fit in the field'
  const field = mount(InputTag, {
    attachTo: document.body,
    props: {
      modelValue: [first, 'Beta', 'Gamma'],
      collapseTags: true,
      collapseTagsTooltip: true,
    },
  })
  const parent = field.element.parentElement!
  parent.style.width = '180px'
  await new Promise(requestAnimationFrame)
  const label = field.get<HTMLElement>('[data-input-tag] [tabindex="0"]').element
  expect(label.textContent).toBe(first)
  expect(label.scrollWidth).toBeGreaterThan(label.clientWidth)
  expect(getComputedStyle(label).textOverflow).toBe('ellipsis')
  expect(field.get('input').element.clientWidth).toBeGreaterThan(0)
  await expect.element(page.getByRole('button', { name: 'Show 2 more tags' })).toBeVisible()
  const badge = field.get('.z-tag-overflow').element
  expect(badge.getBoundingClientRect().right).toBeLessThanOrEqual(field.get('input').element.getBoundingClientRect().left)
  label.focus()
  await expect.element(page.getByRole('tooltip')).toHaveTextContent(first)
  field.get('input').element.focus()
  parent.style.width = '660px'
  await expect.poll(() => field.findAll('[data-input-tag]').length).toBe(3)
  expect(field.find('.z-tag-overflow').exists()).toBe(false)
  expect(field.emitted('change')).toBeUndefined()
})

it('仅有一个长标签时显示原文开头，移除事件保留原值', async () => {
  const first = 'Long label '.repeat(12)
  const field = mount(InputTag, {
    attachTo: document.body,
    props: {
      modelValue: [first],
      collapseTags: true,
    },
    attrs: { style: 'width: 150px' },
  })
  expect(field.find('.z-tag-overflow').exists()).toBe(false)
  const label = field.get('[data-input-tag] .truncate').element
  expect(label.scrollWidth).toBeGreaterThan(label.clientWidth)
  await field.get('[data-input-tag] button').trigger('click')
  expect(field.emitted('removeTag')).toEqual([
    [first, 0],
  ])
  expect(field.emitted('change')).toEqual([
    [[]],
  ])
})

it('exposes collapsed tags and removes a hidden tag by its original index', async () => {
  const field = mount(InputTag, {
    attachTo: document.body,
    props: {
      modelValue: ['Alpha', 'Beta', 'Gamma'],
      collapseTags: true,
      maxCollapseTags: 1,
      collapseTagsTooltip: true,
    },
    attrs: { style: 'width: 380px' },
  })
  const more = page.getByRole('button', { name: 'Show 2 more tags' })
  await more.click()
  const list = page.getByRole('dialog', { name: 'More tags' })
  await expect.element(list.getByText('Beta', { exact: true })).toBeVisible()
  await list.getByRole('button').last().click()
  expect(field.emitted('removeTag')).toEqual([
    ['Gamma', 2],
  ])
  expect(field.emitted('change')).toEqual([
    [
      ['Alpha', 'Beta'],
    ],
  ])
})

function mountDraggableOverflow() {
  const field = mount(InputTag, {
    attachTo: document.body,
    props: {
      'modelValue': ['Alpha', 'Beta', 'Gamma'],
      'draggable': true,
      'collapseTags': true,
      'collapseTagsTooltip': true,
      'maxCollapseTags': 1,
      'onUpdate:modelValue': (modelValue: string[]) => {
        void field.setProps({ modelValue })
      },
    },
    attrs: { style: 'width: 260px' },
  })
  return field
}

it('将隐藏项拖到输入框中时交换两项，中间项不变，快速松手保留让位动画', async () => {
  const field = mountDraggableOverflow()
  await page.getByRole('button', { name: 'Show 2 more tags' }).click()
  const panel = page.getByRole('dialog', { name: 'More tags' })
  const gamma = panel.getByRole('button', { name: 'Gamma', exact: true })
  await expect.element(gamma).toBeVisible()
  expect(field.findAll('[data-tag-handle]')).toHaveLength(2)
  await expect.poll(() => getComputedStyle(field.get('[data-tag-handle]').element).cursor).toBe('grab')
  expect(field.find('[data-tag-handle] svg').exists()).toBe(false)
  const inline = page.elementLocator(field.get('[data-input-tag]').element)
  let preview: string[] | undefined
  field.element.addEventListener('drop', () => {
    // Sortable 提交前，两处原节点就应显示新文字，不依赖动画结束后替换。
    preview = field.findAll('[data-tag-index] .z-tag__content').map(item => item.text())
  }, { capture: true, once: true })
  await gamma.dropTo(inline)
  expect(preview).toEqual(['Gamma', 'Beta', 'Alpha'])
  await expect.poll(() => field.emitted('dragTag')).toEqual([
    [2, 0, 'before'],
  ])
  expect(field.emitted('change')).toEqual([
    [
      ['Gamma', 'Beta', 'Alpha'],
    ],
  ])
  const landing = field.get('[data-tag-index="2"]').element
  expect(getComputedStyle(landing).opacity).toBe('0')
  // 不同长度的标签交换后，浮层重新居中，动画结束时应落在新位置。
  const slide = document.getAnimations().map(animation => animation.effect).find((effect): effect is KeyframeEffect =>
    effect instanceof KeyframeEffect && !!effect.target?.closest('[inert]') && !!effect.target.textContent?.includes('Alpha'))
  const end = new DOMMatrix(String(slide?.getKeyframes().at(-1)?.transform))
  await new Promise(requestAnimationFrame)
  const bounds = landing.getBoundingClientRect()
  expect(Math.abs(end.e - bounds.left)).toBeLessThan(1)
  expect(Math.abs(end.f - bounds.top)).toBeLessThan(1)
  await page.getByRole('button', { name: 'Show 2 more tags' }).hover()
  await expect.poll(() => getComputedStyle(field.get('[data-tag-index="2"]').element).opacity).toBe('1')
  expect(field.get('[data-input-tag]').text()).toContain('Gamma')
  expect(field.findAll('[data-tag-handle]').map(tag => tag.text())).toEqual(['Beta', 'Alpha'])
})

it('浮层内拖动与方向键均按完整下标排序，切换只读后不可再拖动', async () => {
  const field = mountDraggableOverflow()
  const more = page.getByRole('button', { name: 'Show 2 more tags' })
  await more.click()
  const panel = page.getByRole('dialog', { name: 'More tags' })
  const beta = panel.getByRole('button', { name: 'Beta', exact: true })
  await expect.element(beta).toBeVisible()
  await expect.poll(() => getComputedStyle(field.get('[data-tag-handle]').element).cursor).toBe('grab')
  await beta.dropTo(panel.getByRole('button', { name: 'Gamma', exact: true }))
  await expect.poll(() => field.emitted('dragTag')).toEqual([
    [1, 2, 'after'],
  ])
  expect(field.emitted('change')).toEqual([
    [
      ['Alpha', 'Gamma', 'Beta'],
    ],
  ])
  await field.get('[data-tag-handle]').trigger('keydown', { key: 'ArrowUp' })
  expect(field.emitted('change')?.at(-1)).toEqual([
    ['Gamma', 'Alpha', 'Beta'],
  ])
  expect(field.emitted('dragTag')?.at(-1)).toEqual([1, 0, 'before'])
  await field.setProps({ readonly: true })
  expect(field.find('[data-tag-handle]').exists()).toBe(false)
  expect(getComputedStyle(field.get('[data-input-tag]').element).cursor).not.toBe('grab')
})

it('向右拖动一格后快速松手，相邻标签滑动让位且只更新一次', async () => {
  const field = mount(InputTag, {
    attachTo: document.body,
    props: {
      'modelValue': ['Alpha', 'Beta', 'Gamma'],
      'draggable': true,
      'onUpdate:modelValue': (modelValue: string[]) => {
        void field.setProps({ modelValue })
      },
    },
  })
  await expect.poll(() => getComputedStyle(field.get('[data-input-tag]').element).cursor).toBe('grab')
  const neighbor = field.findAll('[data-input-tag]')[1]!.element
  const start = neighbor.getBoundingClientRect().left
  const end = field.get('[data-input-tag]').element.getBoundingClientRect().left
  await page.getByText('Alpha', { exact: true }).dropTo(page.getByText('Beta', { exact: true }))
  await expect.poll(() => {
    const current = neighbor.getBoundingClientRect().left
    return current > end && current < start
  }, { interval: 10 }).toBe(true)
  await expect.poll(() => neighbor.getBoundingClientRect().left).toBe(end)
  expect(field.get('[data-input-tag]').element).toBe(neighbor)
  expect(field.emitted('change')).toEqual([
    [
      ['Beta', 'Alpha', 'Gamma'],
    ],
  ])
  expect(field.emitted('dragTag')).toEqual([
    [0, 1, 'after'],
  ])
  await page.getByText('Gamma', { exact: true }).dropTo(page.getByText('Beta', { exact: true }))
  expect(field.emitted('change')?.at(-1)).toEqual([
    ['Gamma', 'Beta', 'Alpha'],
  ])
  expect(field.emitted('dragTag')?.at(-1)).toEqual([2, 0, 'before'])
  await field.setProps({ readonly: true })
  expect(getComputedStyle(field.get('[data-input-tag]').element).cursor).not.toBe('grab')
})

it.each(['light', 'dark'] as const)('%s 标签在输入框聚焦前后保持弱底色和清晰文字', async (scheme) => {
  applyTheme(document.documentElement, createTheme({ scheme }))
  const field = mount(InputTag, {
    attachTo: document.body,
    props: {
      modelValue: ['0 8 0 0 0'],
    },
  })
  field.element.style.transition = 'none'
  const tag = field.get('[data-input-tag]').element
  const input = field.get('input').element
  for (const focused of [false, true]) {
    if (focused)
      input.focus()
    else
      input.blur()
    await new Promise(requestAnimationFrame)
    const host = getComputedStyle(field.element).getPropertyValue('--z-color-bg-container')
    const background = compositeOnBackground(getComputedStyle(field.element).backgroundColor, host)
    const tagBackground = compositeOnBackground(getComputedStyle(tag).backgroundColor, background)
    const surfaceContrast = contrastRatio(tagBackground, background)
    expect(surfaceContrast).toBeGreaterThanOrEqual(1.1)
    expect(surfaceContrast).toBeLessThanOrEqual(1.25)
    const label = compositeOnBackground(getComputedStyle(tag).color, tagBackground)
    expect(contrastRatio(label, tagBackground)).toBeGreaterThanOrEqual(4.5)
  }
})
