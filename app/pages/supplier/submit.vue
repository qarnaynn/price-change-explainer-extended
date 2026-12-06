<script setup lang="ts">
useHead({ title: "New price" });

type Current = { price: string; currency: string; per: number; source: string } | null;
type Item = { matnr: string; description: string; uom: string | null; inSap: boolean; current: Current; pendingSubmission: number | null };

const loading = ref(true);
const loadError = ref("");
const items = ref<Item[]>([]);
const currencies = ref<string[]>(["MYR"]);
const today = ref("");

const form = reactive({ matnr: "", price: "", currency: "MYR", per: "1", effectiveDate: "", reason: "" });
const errors = reactive<Record<string, string>>({});
const failure = ref("");
const done = ref<{ id: number; flags: string[] } | null>(null);
const busy = ref(false);
const key = ref("");

const chosen = computed(() => items.value.find((i) => i.matnr === form.matnr) ?? null);

function newKey() {
  key.value = (globalThis.crypto?.randomUUID?.() ?? `k${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "");
}

async function load() {
  loading.value = true;
  loadError.value = "";
  try {
    const r = await api<{ today: string; currencies: string[]; items: Item[] }>("/api/supplier/items");
    items.value = r.items;
    currencies.value = r.currencies;
    today.value = r.today;
    if (!form.effectiveDate) form.effectiveDate = r.today;
  } catch (e) {
    loadError.value = toFailure(e).message;
  } finally {
    loading.value = false;
  }
}

function check(): boolean {
  for (const k of Object.keys(errors)) delete errors[k];
  if (!form.matnr) errors.matnr = "Choose an item.";
  const p = priceProblem(form.price);
  if (p) errors.price = p;
  if (!isIsoDate(form.effectiveDate)) errors.effectiveDate = "Enter a valid date.";
  else if (form.effectiveDate < today.value) errors.effectiveDate = "The date cannot be in the past.";
  const r = reasonProblem(form.reason);
  if (r) errors.reason = r;
  return Object.keys(errors).length === 0;
}

async function submit() {
  failure.value = "";
  done.value = null;
  if (!check()) {
    await nextTick();
    (document.querySelector("[aria-invalid='true']") as HTMLElement | null)?.focus();
    return;
  }
  busy.value = true;
  try {
    const r = await api<{ duplicate: boolean; submission: { id: number; flags: string[] } }>("/api/supplier/submissions", {
      method: "POST",
      body: { matnr: form.matnr, price: form.price.trim(), currency: form.currency, per: Number(form.per), effectiveDate: form.effectiveDate, reason: form.reason.trim(), idempotencyKey: key.value },
    });
    done.value = { id: r.submission.id, flags: r.submission.flags };
    form.price = "";
    form.reason = "";
    form.matnr = "";
    newKey();
    await load();
  } catch (e) {
    const f = toFailure(e);
    Object.assign(errors, f.fields);
    if (!Object.keys(f.fields).length) failure.value = f.message;
    else if (f.status === 409) failure.value = f.message;
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  newKey();
  load();
});
</script>

<template>
  <div>
    <h1>Submit a new price</h1>
    <p class="muted">Tell us the new price and why it is changing. The item manager checks your reason before the price is used.</p>

    <p v-if="loading" role="status">Loading your items...</p>
    <div v-else-if="loadError" class="alert error" role="alert">
      {{ loadError }} <button type="button" class="secondary small" @click="load">Try again</button>
    </div>
    <p v-else-if="!items.length" class="alert info">No items are linked to your account yet. Ask the administrator to link them.</p>

    <form v-else class="card" novalidate style="max-width: 720px" @submit.prevent="submit">
      <div v-if="done" class="alert ok" role="status">
        Submission #{{ done.id }} was sent. The item manager has been told.
        <span v-if="done.flags.length"> It was marked for extra checking ({{ done.flags.map((f) => FLAG_TEXT[f] ?? f).join(", ") }}), so it may take a little longer.</span>
      </div>
      <div v-if="failure" class="alert error" role="alert">{{ failure }}</div>

      <div class="field" :class="{ invalid: errors.matnr }">
        <label for="matnr">Item</label>
        <select id="matnr" v-model="form.matnr" :aria-invalid="!!errors.matnr" :aria-describedby="errors.matnr ? 'e-matnr' : 'h-matnr'">
          <option value="">Choose an item</option>
          <option v-for="i in items" :key="i.matnr" :value="i.matnr" :disabled="!!i.pendingSubmission">
            {{ i.description }} ({{ i.matnr }}){{ i.pendingSubmission ? " - waiting for approval" : "" }}
          </option>
        </select>
        <p v-if="chosen" id="h-matnr" class="hint">
          <template v-if="chosen.current">Price in force today: {{ chosen.current.price }} {{ chosen.current.currency }} per {{ chosen.current.per }} ({{ chosen.current.source }}).</template>
          <template v-else>No earlier price is on record for this item.</template>
          <template v-if="!chosen.inSap"> This item is not in SAP yet, so the item manager will check it first.</template>
        </p>
        <p v-else id="h-matnr" class="hint">Only items you supply are listed.</p>
        <FieldError id="e-matnr" :message="errors.matnr" />
      </div>

      <div class="row">
        <div class="field" style="flex: 2; min-width: 160px" :class="{ invalid: errors.price }">
          <label for="price">New price</label>
          <input id="price" v-model="form.price" inputmode="decimal" autocomplete="off" :aria-invalid="!!errors.price" :aria-describedby="errors.price ? 'e-price' : 'h-price'" />
          <p id="h-price" class="hint">Up to 6 decimals, for example 1.8250</p>
          <FieldError id="e-price" :message="errors.price" />
        </div>
        <div class="field" style="flex: 1; min-width: 110px" :class="{ invalid: errors.currency }">
          <label for="currency">Currency</label>
          <select id="currency" v-model="form.currency" :aria-invalid="!!errors.currency" :aria-describedby="errors.currency ? 'e-currency' : undefined">
            <option v-for="c in currencies" :key="c" :value="c">{{ c }}</option>
          </select>
          <FieldError id="e-currency" :message="errors.currency" />
        </div>
        <div class="field" style="flex: 1; min-width: 130px" :class="{ invalid: errors.per }">
          <label for="per">Price is per</label>
          <select id="per" v-model="form.per" :aria-invalid="!!errors.per" :aria-describedby="errors.per ? 'e-per' : undefined">
            <option value="1">1 unit</option>
            <option value="100">100 units</option>
            <option value="1000">1000 units</option>
          </select>
          <FieldError id="e-per" :message="errors.per" />
        </div>
      </div>

      <div class="field" style="max-width: 240px" :class="{ invalid: errors.effectiveDate }">
        <label for="date">Effective from</label>
        <input id="date" v-model="form.effectiveDate" type="date" :min="today" :aria-invalid="!!errors.effectiveDate" :aria-describedby="errors.effectiveDate ? 'e-date' : 'h-date'" />
        <p id="h-date" class="hint">Malaysia date. Today or later.</p>
        <FieldError id="e-date" :message="errors.effectiveDate" />
      </div>

      <div class="field" :class="{ invalid: errors.reason }">
        <label for="reason">Reason for the change (required)</label>
        <textarea id="reason" v-model="form.reason" maxlength="500" :aria-invalid="!!errors.reason" :aria-describedby="errors.reason ? 'e-reason' : 'h-reason'" />
        <p id="h-reason" class="hint">For example: "Aluminium ingot cost up 8% since October". {{ form.reason.length }}/500</p>
        <FieldError id="e-reason" :message="errors.reason" />
      </div>

      <button type="submit" :disabled="busy">{{ busy ? "Sending..." : "Send for approval" }}</button>
    </form>
  </div>
</template>
