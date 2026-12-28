import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { h } from 'vue'
import Progress from '../Progress.vue'
import '../../../styles/index.css'

it('小数缩放下不同位置的直线进度条绘制厚度一致', async () => {
  const bars = mount(() => h('div', {
    style: 'display: grid; gap: 4px; padding: 4px; width: 80px; background: white; zoom: 1.6',
  }, Array.from({ length: 5 }, () => h(Progress, {
    percentage: 100,
    strokeWidth: 4,
    showText: false,
    color: 'black',
  }))), { attachTo: document.body })

  // 布局高度相同时，像素取整仍可能不同。沿填充中线逐行测量实际绘制的厚度。
  const image = new Image()
  image.src = `data:image/png;base64,${await page.screenshot({ element: bars.element, save: false })}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')!
  context.drawImage(image, -Math.floor(image.naturalWidth / 2), 0)
  const pixels = context.getImageData(0, 0, 1, canvas.height).data
  const heights: number[] = []
  let height = 0
  for (let y = 0; y < canvas.height; y++) {
    if (pixels[y * 4]! < 128) {
      height++
    }
    else if (height) {
      heights.push(height)
      height = 0
    }
  }
  expect(heights).toHaveLength(5)
  expect(new Set(heights).size).toBe(1)
})

it('窄列中的微小进度保留可见宽度，读屏值仍用真实百分比，归零后清空', async () => {
  const bar = mount(Progress, {
    attachTo: document.body,
    props: { percentage: 0.01, showText: false },
    attrs: { style: 'width: 100px; --z-progress-min-width: 4px; --z-motion-fast: 0ms' },
  })
  const fill = bar.get('[role=progressbar] > div > div').element
  expect(fill.getBoundingClientRect().width).toBe(4)
  expect(bar.attributes('aria-valuenow')).toBe('0.01')
  await bar.setProps({ percentage: 30 })
  expect(fill.getBoundingClientRect().width).toBe(30)
  await bar.setProps({ percentage: 0 })
  expect(fill.getBoundingClientRect().width).toBe(0)
})
