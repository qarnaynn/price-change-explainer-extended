<script setup lang="ts">
useHead({ title: "SAP export" });

type Exp = { id: number; createdAt: string; filename: string; rowCount: number; createdBy: string | null };

const waiting = ref(0);
const list = ref<Exp[]>([]);
const loading = ref(true);
const error = ref("");
const notice = ref("");
const busy = ref(false);

async function load() {
  loading.value = true;
  try {
    const r = await api<{ waiting: number; exports: Exp[] }>("/api/manager/exports");
    waiting.value = r.waiting;
    list.value = r.exports;
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    loading.value = false;
  }
}

async function make() {
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const r = await api<{ id: number; filename: string; rowCount: number }>("/api/manager/export", { method: "POST", body: {} });
    notice.value = `Export ${r.filename} made with ${r.rowCount} price(s).`;
    await load();
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    busy.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div>
    <h1>SAP export</h1>
    <p class="muted">
      This system cannot write to SAP. Make an export file, then enter the prices in SAP (transaction ME11/ME12) by hand or load them with your usual upload. When SAP is exported again and imported here, each price is ticked off as "in SAP".
    </p>
    <div v-if="notice" class="alert ok" role="status">{{ notice }}</div>
    <div v-if="error" class="alert error" role="alert">{{ error }}</div>
    <div class="card">
      <p><strong>{{ waiting }}</strong> approved price(s) are not in an export file yet.</p>
      <button type="button" :disabled="busy || waiting === 0" @click="make">{{ busy ? "Making file..." : "Make export file" }}</button>
    </div>

    <h2>Earlier export files</h2>
    <p v-if="loading" role="status">Loading...</p>
    <p v-else-if="!list.length" class="alert info">No export has been made yet.</p>
    <div v-else class="tablewrap" role="region" aria-label="Export files" tabindex="0">
      <table class="stack">
        <thead><tr><th>File</th><th>Made</th><th>By</th><th class="num">Prices</th><th><span class="sr-only">Download</span></th></tr></thead>
        <tbody>
          <tr v-for="e in list" :key="e.id">
            <td data-label="File">{{ e.filename }}</td>
            <td data-label="Made">{{ when(e.createdAt) }}</td>
            <td data-label="By">{{ e.createdBy }}</td>
            <td data-label="Prices" class="num">{{ e.rowCount }}</td>
            <td><a class="btn secondary small" :href="`/api/manager/exports/${e.id}`" download>Download</a></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
