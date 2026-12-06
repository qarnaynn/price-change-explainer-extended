<script setup lang="ts">
useHead({ title: "Re-costing" });

type Offer = { lifnr: string; supplierName: string; price: string; currency: string; per: number; source: "sap" | "submission"; submissionId: number | null; validFrom: string };
type Note = { id: number; supplier: string; effectiveDate: string; reason: string; status: string; price: string; currency: string; per: number };
type Line = {
  itemNo: string;
  matnr: string;
  description: string;
  qty: string;
  uom: string;
  sapUnit: string | null;
  oldUnit: string | null;
  newUnit: string;
  newValue: string;
  deltaVsSap: string | null;
  deltaVsOld: string | null;
  shareVsSap: string | null;
  shareVsOld: string | null;
  usesSubmission: boolean;
  offers: Offer[];
  submissions: Note[];
  problems: string[];
};
type Recost = {
  product: string;
  description: string;
  asOf: string;
  includePending: boolean;
  sapCostingDate: string | null;
  check: { ok: boolean; total: number; matched: number; mismatches: { matnr: string; ours: string; sap: string }[] };
  totals: { sap: string | null; old: string | null; oldCostingDate: string | null; recosted: string; deltaVsSap: string | null; deltaVsOld: string | null };
  lines: Line[];
};
type Evidence = { id: string; supplier: string; effective: string; price: string; reason: string };
type Answer = {
  source: "ai" | "data";
  notice: string | null;
  summary: string;
  items: { matnr: string; name: string; changeValue: string; sharePct: string | null; explanation: string; evidence: Evidence[] }[];
  cautions: string[];
  model: string | null;
  promptVersion: string;
};

const products = ref<{ matnr: string; description: string }[]>([]);
const product = ref("");
const date = ref("");
const today = ref("");
const changeDates = ref<string[]>([]);
const includePending = ref(false);
const base = ref<"sap" | "old">("sap");
const data = ref<Recost | null>(null);
const loading = ref(false);
const error = ref("");

const answer = ref<Answer | null>(null);
const aiBusy = ref(false);
const aiError = ref("");
const aiElapsed = ref(0);
let timer: ReturnType<typeof setInterval> | null = null;

const delta = (l: Line) => (base.value === "sap" ? l.deltaVsSap : l.deltaVsOld);
const share = (l: Line) => (base.value === "sap" ? l.shareVsSap : l.shareVsOld);
const fromUnit = (l: Line) => (base.value === "sap" ? l.sapUnit : l.oldUnit);
const totalDelta = computed(() => (data.value ? (base.value === "sap" ? data.value.totals.deltaVsSap : data.value.totals.deltaVsOld) : null));
const changedCount = computed(() => data.value?.lines.filter((l) => Number(delta(l) ?? 0) !== 0).length ?? 0);

async function loadProducts() {
  try {
    const r = await api<{ products: { matnr: string; description: string }[] }>("/api/procurement/products");
    products.value = r.products;
    if (r.products.length && !product.value) product.value = r.products[0].matnr;
  } catch (e) {
    error.value = toFailure(e).message;
  }
}

async function recost(first = false) {
  if (!product.value) return;
  loading.value = true;
  error.value = "";
  answer.value = null;
  aiError.value = "";
  try {
    const r = await api<{ today: string; changeDates: string[]; recost: Recost }>("/api/procurement/recost", {
      query: { product: product.value, date: date.value || new Date().toISOString().slice(0, 10), includePending: includePending.value ? "1" : "0" },
    });
    today.value = r.today;
    changeDates.value = r.changeDates;
    if (first && !date.value) {
      date.value = r.changeDates.length ? r.changeDates[r.changeDates.length - 1] : r.today;
      if (date.value !== r.recost.asOf) return await recost();
    }
    data.value = r.recost;
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    loading.value = false;
  }
}

function startTimer() {
  aiElapsed.value = 0;
  timer = setInterval(() => (aiElapsed.value += 1), 1000);
}

async function explainIt() {
  if (!data.value) return;
  aiBusy.value = true;
  aiError.value = "";
  answer.value = null;
  startTimer();
  try {
    const r = await api<{ answer: Answer }>("/api/procurement/explain", {
      method: "POST",
      body: { product: data.value.product, date: data.value.asOf, includePending: includePending.value, base: base.value },
    });
    answer.value = r.answer;
  } catch (e) {
    const f = toFailure(e);
    aiError.value = f.message;
    const fb = f.data.fallback as Answer | undefined;
    if (fb) answer.value = fb;
  } finally {
    aiBusy.value = false;
    if (timer) clearInterval(timer);
  }
}

function why(l: Line): string {
  const used = l.offers.filter((o) => o.source === "submission");
  if (!used.length) return "";
  return used
    .map((o) => {
      const n = l.submissions.find((s) => s.id === o.submissionId);
      return `${o.supplierName}: ${o.price} ${o.currency}/${o.per} from ${o.validFrom}${n ? ` - "${n.reason}"` : ""} (#${o.submissionId})`;
    })
    .join("\n");
}

watch([product, includePending], () => {
  if (data.value) recost();
});

onMounted(async () => {
  await loadProducts();
  await recost(true);
});
onBeforeUnmount(() => timer && clearInterval(timer));
</script>

<template>
  <div>
    <h1>Re-costing</h1>
    <p class="muted">See a product costed with the prices suppliers submitted, next to what SAP shows now and last year's BOM.</p>

    <form class="card row" @submit.prevent="recost()">
      <div class="field" style="min-width: 240px; flex: 2">
        <label for="product">Product</label>
        <select id="product" v-model="product">
          <option v-for="p in products" :key="p.matnr" :value="p.matnr">{{ p.description }} ({{ p.matnr }})</option>
        </select>
      </div>
      <div class="field" style="min-width: 170px">
        <label for="date">Costing date</label>
        <input id="date" v-model="date" type="date" />
      </div>
      <div class="field" style="min-width: 190px">
        <label for="base">Compare with</label>
        <select id="base" v-model="base">
          <option value="sap">SAP costed BOM now</option>
          <option value="old">Last year's BOM</option>
        </select>
      </div>
      <div class="field">
        <label class="check" for="pending"><input id="pending" v-model="includePending" type="checkbox" /> Include pending submissions</label>
      </div>
      <div class="field"><button type="submit" :disabled="loading">{{ loading ? "Working..." : "Re-cost" }}</button></div>
    </form>

    <p v-if="changeDates.length" class="small">
      Dates when approved prices start:
      <button v-for="d in changeDates" :key="d" type="button" class="secondary small" style="margin-right: 0.3rem" @click="date = d; recost()">{{ d }}</button>
    </p>

    <div v-if="error" class="alert error" role="alert">{{ error }}</div>
    <p v-if="loading && !data" role="status">Re-costing...</p>

    <template v-if="data">
      <div v-if="data.check.ok" class="alert ok" role="status">
        Check passed: re-costing without any submission gives SAP's own cost for all {{ data.check.matched }} of {{ data.check.total }} lines (costing date {{ data.sapCostingDate }}). Submissions are applied.
      </div>
      <div v-else class="alert error" role="alert">
        Check failed: {{ data.check.total - data.check.matched }} of {{ data.check.total }} lines do not match SAP, so no submission was applied. Ask the administrator to re-run the SAP import.
        <ul><li v-for="m in data.check.mismatches" :key="m.matnr">Item {{ m.matnr }}: we get {{ m.ours }}, SAP says {{ m.sap }}</li></ul>
      </div>
      <div v-if="data.includePending" class="alert warn">Pending submissions are included. They are not approved yet.</div>

      <section class="card" aria-label="Totals">
        <h2 style="margin-top: 0">{{ data.description }} <span class="small muted">({{ data.product }}) as at {{ data.asOf }}</span></h2>
        <div class="stats">
          <div class="stat"><span class="small muted">Last year's BOM</span><span class="v">{{ money(data.totals.old) }}</span><span class="small">MYR, {{ data.totals.oldCostingDate ?? "date unknown" }}</span></div>
          <div class="stat"><span class="small muted">SAP costed BOM now</span><span class="v">{{ money(data.totals.sap) }}</span><span class="small">MYR, {{ data.sapCostingDate }}</span></div>
          <div class="stat"><span class="small muted">Re-costed with submissions</span><span class="v">{{ money(data.totals.recosted) }}</span><span class="small">MYR</span></div>
          <div class="stat"><span class="small muted">Change vs {{ base === "sap" ? "SAP now" : "last year" }}</span><span class="v">{{ signed(totalDelta) }}</span><span class="small">{{ changedCount }} of {{ data.lines.length }} items changed</span></div>
        </div>
      </section>

      <section aria-label="Items">
        <h2>Items</h2>
        <div class="tablewrap" role="region" aria-label="Re-costed items" tabindex="0">
          <table class="stack">
            <thead>
              <tr>
                <th>Item</th><th class="num">Qty</th>
                <th class="num">{{ base === "sap" ? "SAP now" : "Last year" }} (unit)</th>
                <th class="num">Re-costed (unit)</th>
                <th class="num">Change (MYR)</th>
                <th class="num">Share of change</th>
                <th>Submitted price and reason</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="l in data.lines" :key="l.itemNo" :class="{ changed: Number(delta(l) ?? 0) !== 0 }">
                <td data-label="Item">{{ l.description }}<br /><span class="small muted">{{ l.matnr }}</span></td>
                <td data-label="Qty" class="num">{{ Number(l.qty) }} {{ l.uom }}</td>
                <td data-label="From (unit)" class="num">{{ money(fromUnit(l), 5) }}</td>
                <td data-label="Re-costed (unit)" class="num">{{ money(l.newUnit, 5) }}</td>
                <td data-label="Change (MYR)" class="num">
                  {{ signed(delta(l)) }}
                  <span v-if="Number(delta(l) ?? 0) > 0" class="badge up">up</span>
                  <span v-else-if="Number(delta(l) ?? 0) < 0" class="badge down">down</span>
                </td>
                <td data-label="Share of change" class="num">{{ share(l) === null ? "" : share(l) + "%" }}</td>
                <td data-label="Submitted price and reason" class="small" style="white-space: pre-line">{{ why(l) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="card" aria-labelledby="ai-h">
        <h2 id="ai-h" style="margin-top: 0">Why did it change?</h2>
        <p class="muted small">The numbers above come from code. The AI only writes the explanation, and every reason it gives is checked against the submissions before you see it.</p>
        <button type="button" :disabled="aiBusy || !data.check.ok" @click="explainIt">{{ aiBusy ? "Asking..." : "Explain the change" }}</button>
        <div v-if="aiBusy" role="status" aria-live="polite" style="margin-top: 0.8rem">
          <p>Working on it. {{ aiElapsed }} s of up to 30 s. If the AI is slow you get the data-only answer instead.</p>
          <div class="progress" aria-hidden="true"><span :style="{ width: Math.min(100, (aiElapsed / 30) * 100) + '%' }" /></div>
        </div>
        <div v-if="aiError" class="alert warn" role="alert">{{ aiError }}</div>
        <div v-if="answer" style="margin-top: 1rem" aria-live="polite">
          <p>
            <span class="badge" :class="answer.source === 'ai' ? 'approved' : 'withdrawn'">{{ answer.source === "ai" ? "AI answer, checked against the data" : "Data-only answer" }}</span>
            <span v-if="answer.model" class="small muted"> {{ answer.model }}, prompt {{ answer.promptVersion }}</span>
          </p>
          <p v-if="answer.notice" class="alert info">{{ answer.notice }}</p>
          <p>{{ answer.summary }}</p>
          <ul v-if="answer.items.length">
            <li v-for="it in answer.items" :key="it.matnr">
              <strong>{{ it.name }}</strong> ({{ signed(it.changeValue) }} MYR<span v-if="it.sharePct">, {{ it.sharePct }}% of the change</span>): {{ it.explanation }}
              <ul v-if="it.evidence.length">
                <li v-for="e in it.evidence" :key="e.id" class="small">{{ e.id }}: {{ e.supplier }}, {{ e.price }}, from {{ e.effective }}: "{{ e.reason }}"</li>
              </ul>
            </li>
          </ul>
          <ul v-if="answer.cautions.length" class="small"><li v-for="c in answer.cautions" :key="c">{{ c }}</li></ul>
        </div>
      </section>
    </template>
  </div>
</template>
