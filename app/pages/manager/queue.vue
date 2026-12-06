<script setup lang="ts">
useHead({ title: "Approval queue" });

type Sub = {
  id: number;
  matnr: string;
  itemDescription: string;
  lifnr: string;
  supplierName: string;
  submittedBy: string;
  price: string;
  currency: string;
  per: number;
  effectiveDate: string;
  reason: string;
  status: string;
  stage: string;
  flags: string[];
  baseline: { price: string; currency: string; per: number; source: string } | null;
  changePct: string | null;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
};

const tab = ref<"pending" | "flagged" | "approved" | "rejected" | "all">("pending");
const search = ref("");
const rows = ref<Sub[]>([]);
const total = ref(0);
const loading = ref(true);
const error = ref("");
const notice = ref("");
const forms = reactive<Record<number, { checked: boolean; note: string; error: string; busy: boolean }>>({});

function form(id: number) {
  if (!forms[id]) forms[id] = { checked: false, note: "", error: "", busy: false };
  return forms[id];
}

async function load(more = false) {
  loading.value = true;
  error.value = "";
  const q: Record<string, string | number> = { limit: 25, offset: more ? rows.value.length : 0 };
  if (tab.value === "pending") q.status = "pending";
  else if (tab.value === "flagged") {
    q.status = "pending";
    q.flagged = "1";
  } else if (tab.value !== "all") q.status = tab.value;
  if (search.value.trim()) q.search = search.value.trim();
  try {
    const r = await api<{ total: number; submissions: Sub[] }>("/api/manager/submissions", { query: q });
    total.value = r.total;
    rows.value = more ? [...rows.value, ...r.submissions] : r.submissions;
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    loading.value = false;
  }
}

async function decide(s: Sub, decision: "approved" | "rejected") {
  const f = form(s.id);
  f.error = "";
  if (!f.checked) {
    f.error = "Tick the box to confirm you checked the supplier's reason.";
    return;
  }
  if (decision === "rejected" && f.note.trim().length < 10) {
    f.error = "Say why you are rejecting it (at least 10 characters).";
    return;
  }
  f.busy = true;
  try {
    await api(`/api/manager/submissions/${s.id}/decision`, { method: "POST", body: { decision, note: f.note, reasonChecked: true } });
    notice.value = `Submission #${s.id} was ${decision}.`;
    await load();
  } catch (e) {
    f.error = toFailure(e).message;
  } finally {
    f.busy = false;
  }
}

function pick(t: typeof tab.value) {
  tab.value = t;
  load();
}

onMounted(() => load());
</script>

<template>
  <div>
    <h1>Approval queue</h1>
    <p class="muted">Check each supplier's reason. An approved price takes effect on its date and goes into the next SAP export file.</p>

    <div class="tabs" role="group" aria-label="Filter submissions">
      <button v-for="t in (['pending', 'flagged', 'approved', 'rejected', 'all'] as const)" :key="t" type="button" :aria-pressed="tab === t" @click="pick(t)">
        {{ { pending: "Waiting", flagged: "Needs attention", approved: "Approved", rejected: "Rejected", all: "All" }[t] }}
      </button>
    </div>
    <form class="row" role="search" @submit.prevent="load()">
      <div class="field" style="min-width: 220px; flex: 1">
        <label for="search">Search item or supplier</label>
        <input id="search" v-model="search" type="search" />
      </div>
      <button type="submit" class="secondary">Search</button>
    </form>

    <div v-if="notice" class="alert ok" role="status">{{ notice }}</div>
    <div v-if="error" class="alert error" role="alert">{{ error }} <button type="button" class="secondary small" @click="load()">Try again</button></div>
    <p v-if="loading && !rows.length" role="status">Loading...</p>
    <p v-else-if="!rows.length && !error" class="alert info">Nothing here.</p>

    <article v-for="s in rows" :key="s.id" class="card" :aria-labelledby="`s${s.id}`">
      <div class="row" style="justify-content: space-between; align-items: start">
        <div>
          <h2 :id="`s${s.id}`" style="margin-top: 0">#{{ s.id }} {{ s.itemDescription }} <span class="small muted">({{ s.matnr }})</span></h2>
          <p>{{ s.supplierName }} <span class="small muted">({{ s.lifnr }}), sent {{ when(s.createdAt) }} by {{ s.submittedBy }}</span></p>
        </div>
        <StatusBadge :status="s.status" :stage="s.stage" />
      </div>
      <div class="stats">
        <div class="stat"><span class="small muted">New price</span><span class="v">{{ s.price }}</span><span class="small">{{ s.currency }} per {{ s.per }}, from {{ s.effectiveDate }}</span></div>
        <div class="stat">
          <span class="small muted">Latest price</span>
          <span class="v">{{ s.baseline ? s.baseline.price : "none" }}</span>
          <span class="small">{{ s.baseline ? `${s.baseline.currency} per ${s.baseline.per} (${s.baseline.source})` : "no earlier price on record" }}</span>
        </div>
        <div class="stat">
          <span class="small muted">Change in MYR</span>
          <span class="v">{{ s.changePct === null ? "n/a" : (Number(s.changePct) > 0 ? "+" : "") + s.changePct + "%" }}</span>
        </div>
      </div>
      <p v-if="s.flags.length"><span v-for="f in s.flags" :key="f" class="badge flag" style="margin-right: 0.4rem">{{ FLAG_TEXT[f] ?? f }}</span></p>
      <h3>Supplier's reason</h3>
      <blockquote class="quote">{{ s.reason }}</blockquote>
      <p v-if="s.decidedAt" class="small">{{ STATUS_TEXT[s.status] }} by {{ s.decidedBy }} on {{ when(s.decidedAt) }}<template v-if="s.decisionNote">: {{ s.decisionNote }}</template></p>

      <form v-if="s.status === 'pending'" novalidate @submit.prevent>
        <div class="field">
          <label :for="`note${s.id}`">Note {{ s.flags.includes('large_change') || s.flags.includes('not_in_sap') ? "(required to approve this one)" : "(required to reject)" }}</label>
          <textarea :id="`note${s.id}`" v-model="form(s.id).note" maxlength="500" style="min-height: 3.5rem" />
        </div>
        <div class="field">
          <label class="check" :for="`chk${s.id}`"><input :id="`chk${s.id}`" v-model="form(s.id).checked" type="checkbox" /> I checked the supplier's reason</label>
        </div>
        <p v-if="form(s.id).error" class="err" role="alert">{{ form(s.id).error }}</p>
        <div class="row">
          <button type="button" :disabled="form(s.id).busy" @click="decide(s, 'approved')">Approve</button>
          <button type="button" class="danger" :disabled="form(s.id).busy" @click="decide(s, 'rejected')">Reject</button>
        </div>
      </form>
    </article>
    <p v-if="rows.length < total"><button type="button" class="secondary" :disabled="loading" @click="load(true)">Show more ({{ total - rows.length }} left)</button></p>
  </div>
</template>
