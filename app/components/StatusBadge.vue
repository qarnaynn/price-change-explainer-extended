<script setup lang="ts">
defineProps<{ status: string; stage?: string }>();
</script>

<template>
  <span class="badge" :class="status">{{ stage && stage !== status ? stage : STATUS_TEXT[status] ?? status }}</span>
</template>
