<script setup lang="ts">
useHead({ title: "My submissions" });

type Sub = {
  id: number;
  matnr: string;
  itemDescription: string;
  price: string;
  currency: string;
  per: number;
  effectiveDate: string;
  reason: string;
  status: string;
  stage: string;
  flags: string[];
  changePct: string | null;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
};

const rows = ref<Sub[]>([]);
const total = ref(0);
const loading = ref(true);
const error = ref("");
const notice = ref("");

async function load(more = false) {
  loading.value = true;
  error.value = "";
  try {
    const r = await api<{ total: number; submissions: Sub[] }>("/api/supplier/submissions", { query: { limit: 25, offset: more ? rows.value.length : 0 } });
    total.value = r.total;
    rows.value = more ? [...rows.value, ...r.submissions] : r.submissions;
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    loading.value = false;
  }
}

async function withdraw(id: number) {
  notice.value = "";
  try {
    await api(`/api/supplier/submissions/${id}/withdraw`, { method: "POST", body: {} });
    notice.value = `Submission #${id} was withdrawn.`;
    await load();
  } catch (e) {
    error.value = toFailure(e).message;
  }
}

onMounted(() => load());
</script>

<template>
  <div>
    <h1>My submissions</h1>
    <p class="muted">Everything you have sent stays here. Nothing is overwritten.</p>
    <div v-if="notice" class="alert ok" role="status">{{ notice }}</div>
    <div v-if="error" class="alert error" role="alert">{{ error }} <button type="button" class="secondary small" @click="load()">Try again</button></div>
    <p v-if="loading && !rows.length" role="status">Loading...</p>
    <p v-else-if="!rows.length && !error" class="alert info">You have not submitted any prices yet.</p>
    <div v-else class="tablewrap" role="region" aria-label="Submission history" tabindex="0">
      <table class="stack">
        <thead>
          <tr><th>No.</th><th>Item</th><th class="num">New price</th><th>Effective</th><th>Reason</th><th>Status</th><th>Sent</th><th><span class="sr-only">Action</span></th></tr>
        </thead>
        <tbody>
          <tr v-for="s in rows" :key="s.id">
            <td data-label="No.">#{{ s.id }}</td>
            <td data-label="Item">{{ s.itemDescription }}<br /><span class="small muted">{{ s.matnr }}</span></td>
            <td data-label="New price" class="num nowrap">{{ s.price }} {{ s.currency }}<br /><span class="small muted">per {{ s.per }}</span><template v-if="s.changePct"><br /><span class="small">{{ Number(s.changePct) > 0 ? "+" : "" }}{{ s.changePct }}%</span></template></td>
            <td data-label="Effective" class="nowrap">{{ s.effectiveDate }}</td>
            <td data-label="Reason">{{ s.reason }}</td>
            <td data-label="Status">
              <StatusBadge :status="s.status" :stage="s.stage" />
              <p v-if="s.decisionNote" class="small">Item manager: {{ s.decisionNote }}</p>
              <p v-if="s.decidedAt" class="small muted">{{ when(s.decidedAt) }}</p>
            </td>
            <td data-label="Sent" class="small">{{ when(s.createdAt) }}</td>
            <td><button v-if="s.status === 'pending'" type="button" class="secondary small" @click="withdraw(s.id)">Withdraw</button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="rows.length < total"><button type="button" class="secondary" :disabled="loading" @click="load(true)">Show more ({{ total - rows.length }} left)</button></p>
  </div>
</template>
