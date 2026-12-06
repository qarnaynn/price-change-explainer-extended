<script setup lang="ts">
useHead({ title: "Audit trail" });

type Entry = { id: number; ts: string; actor: string | null; action: string; targetType: string | null; targetId: string | null; oldValue: string | null; newValue: string | null; reason: string | null; requestId: string | null };

const entries = ref<Entry[]>([]);
const total = ref(0);
const action = ref("");
const actor = ref("");
const loading = ref(true);
const error = ref("");

async function load(more = false) {
  loading.value = true;
  error.value = "";
  try {
    const r = await api<{ total: number; entries: Entry[] }>("/api/admin/audit", { query: { limit: 50, offset: more ? entries.value.length : 0, action: action.value || undefined, actor: actor.value || undefined } });
    total.value = r.total;
    entries.value = more ? [...entries.value, ...r.entries] : r.entries;
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    loading.value = false;
  }
}

onMounted(() => load());
</script>

<template>
  <div>
    <h1>Audit trail</h1>
    <p class="muted">Every sign-in, submission, decision and price change. The application can add to this list but not edit or delete it.</p>
    <form class="row" role="search" @submit.prevent="load()">
      <div class="field" style="min-width: 200px">
        <label for="a-action">Action starts with</label>
        <input id="a-action" v-model="action" placeholder="for example submission" />
      </div>
      <div class="field" style="min-width: 200px">
        <label for="a-actor">Person</label>
        <input id="a-actor" v-model="actor" />
      </div>
      <div class="field"><button type="submit" class="secondary">Filter</button></div>
    </form>
    <div v-if="error" class="alert error" role="alert">{{ error }}</div>
    <p v-if="loading && !entries.length" role="status">Loading...</p>
    <div v-else class="tablewrap" role="region" aria-label="Audit entries" tabindex="0">
      <table class="stack">
        <thead><tr><th>No.</th><th>When</th><th>Who</th><th>What</th><th>Target</th><th>Old value</th><th>New value</th><th>Reason</th></tr></thead>
        <tbody>
          <tr v-for="e in entries" :key="e.id">
            <td data-label="No.">{{ e.id }}</td>
            <td data-label="When" class="small nowrap">{{ when(e.ts) }}</td>
            <td data-label="Who">{{ e.actor }}</td>
            <td data-label="What">{{ e.action }}</td>
            <td data-label="Target" class="small">{{ e.targetType }} {{ e.targetId }}</td>
            <td data-label="Old value" class="small" style="word-break: break-word">{{ e.oldValue }}</td>
            <td data-label="New value" class="small" style="word-break: break-word">{{ e.newValue }}</td>
            <td data-label="Reason" class="small">{{ e.reason }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="entries.length < total"><button type="button" class="secondary" :disabled="loading" @click="load(true)">Show more ({{ total - entries.length }} left)</button></p>
  </div>
</template>
