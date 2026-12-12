<script setup lang="ts">
import PaginationDemo from '../examples/PaginationDemo.vue'
</script>

# Pagination 分页

将较长的列表分成多页。

## 基础用法

通过 `total` 设置总条数，使用 `v-model:current-page` 和 `v-model:page-size` 绑定页码和每页条数

<DemoExample wide>

<ClientOnly>
  <PaginationDemo />
</ClientOnly>

<template #source>

<<< @/examples/PaginationDemo.vue

</template>

</DemoExample>

## Pagination API {#api}

### 属性

| 属性                   | 说明                   | 类型            | 默认值              |
| ---------------------- | ---------------------- | --------------- | ------------------- |
| `size`                 | 组件尺寸，未指定时继承 | `ComponentSize` | `'small'`           |
| `hide-on-single-page`  | 不足两页时隐藏分页     | `boolean`       | `false`             |
| `v-model:current-page` | 当前页码               | `number`        | `1`                 |
| `v-model:page-size`    | 每页条数               | `number`        | `20`                |
| `total`                | 总条数                 | `number`        | 必填                |
| `page-sizes`           | 条数选项               | `number[]`      | `[10, 20, 50, 100]` |
| `disabled`             | 禁用全部操作           | `boolean`       | `false`             |

### 事件

| 事件                 | 说明             | 参数           |
| -------------------- | ---------------- | -------------- |
| `update:currentPage` | 更新当前页码     | `page: number` |
| `update:pageSize`    | 更新每页条数     | `size: number` |
| `current-change`     | 用户切换页码     | `page: number` |
| `size-change`        | 用户调整每页条数 | `size: number` |

改变每页条数时，分页组件会保留当前页码。若需回到第一页，在 `size-change` 中将页码设为 `1`，再加载对应的数据

直接修改绑定值不会触发 `current-change` 或 `size-change`。页码超出范围时，组件只限制显示和操作范围。总条数按非负整数显示，缺失、非数值或非有限值按 `0` 处理。没有数据时显示第 1 页
