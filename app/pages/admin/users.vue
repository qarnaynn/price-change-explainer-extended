<script setup lang="ts">
useHead({ title: "Accounts" });

type U = { id: number; username: string; displayName: string; role: string; lifnr: string | null; supplierName: string | null; contactEmail: string | null; active: boolean; mustChangePassword: boolean; locked: boolean; lastLoginAt: string | null };
type Sup = { lifnr: string; name: string; inSap: boolean };

const users = ref<U[]>([]);
const suppliers = ref<Sup[]>([]);
const loading = ref(true);
const error = ref("");
const secret = ref<{ who: string; password: string } | null>(null);

const f = reactive({ username: "", displayName: "", role: "supplier", lifnr: "", contactEmail: "" });
const errs = reactive<Record<string, string>>({});
const busy = ref(false);

const sf = reactive({ name: "", country: "" });
const sErr = ref("");
const sOk = ref("");
const lf = reactive({ matnr: "", lifnr: "", description: "" });
const lErr = ref("");
const lOk = ref("");

async function load() {
  loading.value = true;
  try {
    const r = await api<{ users: U[]; suppliers: Sup[] }>("/api/admin/users");
    users.value = r.users;
    suppliers.value = r.suppliers;
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    loading.value = false;
  }
}

async function create() {
  for (const k of Object.keys(errs)) delete errs[k];
  error.value = "";
  secret.value = null;
  if (!/^[a-z0-9._-]{3,32}$/i.test(f.username.trim())) errs.username = "Use 3 to 32 letters, digits, dots, dashes or underscores.";
  if (f.displayName.trim().length < 2) errs.displayName = "Enter a name.";
  if (f.role === "supplier" && !f.lifnr) errs.lifnr = "Choose the supplier this account belongs to.";
  if (Object.keys(errs).length) return;
  busy.value = true;
  try {
    const r = await api<{ username: string; temporaryPassword: string }>("/api/admin/users", {
      method: "POST",
      body: { username: f.username.trim(), displayName: f.displayName.trim(), role: f.role, lifnr: f.role === "supplier" ? f.lifnr : undefined, contactEmail: f.contactEmail.trim() || undefined },
    });
    secret.value = { who: r.username, password: r.temporaryPassword };
    f.username = f.displayName = f.contactEmail = "";
    await load();
  } catch (e) {
    const x = toFailure(e);
    Object.assign(errs, x.fields);
    if (!Object.keys(x.fields).length) error.value = x.message;
  } finally {
    busy.value = false;
  }
}

async function act(u: U, action: "disable" | "enable" | "reset_password") {
  error.value = "";
  secret.value = null;
  try {
    const r = await api<{ temporaryPassword?: string }>(`/api/admin/users/${u.id}`, { method: "PATCH", body: { action } });
    if (r.temporaryPassword) secret.value = { who: u.username, password: r.temporaryPassword };
    await load();
  } catch (e) {
    error.value = toFailure(e).message;
  }
}

async function addSupplier() {
  sErr.value = sOk.value = "";
  try {
    const r = await api<{ lifnr: string }>("/api/admin/suppliers", { method: "POST", body: { name: sf.name, country: sf.country || undefined } });
    sOk.value = `Supplier created as ${r.lifnr}. It is marked "not in SAP" until SAP knows it.`;
    sf.name = sf.country = "";
    await load();
  } catch (e) {
    sErr.value = toFailure(e).message;
  }
}

async function addLink() {
  lErr.value = lOk.value = "";
  try {
    await api("/api/admin/item-links", { method: "POST", body: { matnr: lf.matnr, lifnr: lf.lifnr, description: lf.description || undefined } });
    lOk.value = "Linked. Submissions for it are marked 'not in SAP'.";
    lf.matnr = lf.description = "";
  } catch (e) {
    lErr.value = toFailure(e).message;
  }
}

onMounted(load);
</script>

<template>
  <div>
    <h1>Accounts</h1>
    <div v-if="error" class="alert error" role="alert">{{ error }}</div>
    <div v-if="secret" class="alert warn" role="status">
      Password for <strong>{{ secret.who }}</strong>: <code>{{ secret.password }}</code><br />
      Shown once. Give it to the person safely. They must change it when they first sign in.
    </div>

    <section class="card" aria-labelledby="new-h">
      <h2 id="new-h" style="margin-top: 0">Create an account</h2>
      <form novalidate @submit.prevent="create">
        <div class="row">
          <div class="field" style="min-width: 200px; flex: 1" :class="{ invalid: errs.username }">
            <label for="u-name">Username</label>
            <input id="u-name" v-model="f.username" autocapitalize="none" :aria-invalid="!!errs.username" />
            <FieldError id="e-u" :message="errs.username" />
          </div>
          <div class="field" style="min-width: 200px; flex: 1" :class="{ invalid: errs.displayName }">
            <label for="u-disp">Name</label>
            <input id="u-disp" v-model="f.displayName" :aria-invalid="!!errs.displayName" />
            <FieldError id="e-d" :message="errs.displayName" />
          </div>
          <div class="field" style="min-width: 170px">
            <label for="u-role">Role</label>
            <select id="u-role" v-model="f.role">
              <option v-for="(t, r) in ROLE_TEXT" :key="r" :value="r">{{ t }}</option>
            </select>
          </div>
        </div>
        <div class="row">
          <div v-if="f.role === 'supplier'" class="field" style="min-width: 260px; flex: 1" :class="{ invalid: errs.lifnr }">
            <label for="u-sup">Supplier</label>
            <select id="u-sup" v-model="f.lifnr" :aria-invalid="!!errs.lifnr">
              <option value="">Choose a supplier</option>
              <option v-for="s in suppliers" :key="s.lifnr" :value="s.lifnr">{{ s.name }} ({{ s.lifnr }}){{ s.inSap ? "" : " - not in SAP" }}</option>
            </select>
            <FieldError id="e-l" :message="errs.lifnr" />
          </div>
          <div class="field" style="min-width: 260px; flex: 1">
            <label for="u-mail">Contact email (optional)</label>
            <input id="u-mail" v-model="f.contactEmail" type="email" autocomplete="off" />
            <p class="hint">Only used for notifications. Leave it empty if not needed.</p>
          </div>
        </div>
        <button type="submit" :disabled="busy">{{ busy ? "Creating..." : "Create account" }}</button>
      </form>
    </section>

    <h2>All accounts</h2>
    <p v-if="loading" role="status">Loading...</p>
    <div v-else class="tablewrap" role="region" aria-label="Accounts" tabindex="0">
      <table class="stack">
        <thead><tr><th>Username</th><th>Name</th><th>Role</th><th>Supplier</th><th>State</th><th>Last sign-in</th><th><span class="sr-only">Actions</span></th></tr></thead>
        <tbody>
          <tr v-for="u in users" :key="u.id">
            <td data-label="Username">{{ u.username }}</td>
            <td data-label="Name">{{ u.displayName }}</td>
            <td data-label="Role">{{ ROLE_TEXT[u.role] }}</td>
            <td data-label="Supplier">{{ u.supplierName ?? "" }}</td>
            <td data-label="State">
              <span class="badge" :class="u.active ? 'approved' : 'withdrawn'">{{ u.active ? "Active" : "Disabled" }}</span>
              <span v-if="u.locked" class="badge flag"> Locked</span>
              <span v-if="u.mustChangePassword" class="small"> must change password</span>
            </td>
            <td data-label="Last sign-in" class="small">{{ u.lastLoginAt ? when(u.lastLoginAt) : "never" }}</td>
            <td>
              <button v-if="u.active" type="button" class="secondary small" @click="act(u, 'disable')">Disable</button>
              <button v-else type="button" class="secondary small" @click="act(u, 'enable')">Enable</button>
              <button type="button" class="secondary small" @click="act(u, 'reset_password')">Reset password</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="grid two">
      <section class="card" aria-labelledby="sup-h">
        <h2 id="sup-h" style="margin-top: 0">Supplier SAP does not know yet</h2>
        <p class="small muted">It can submit prices, but each one is flagged "not in SAP" and the export file says to create the vendor in SAP first.</p>
        <div v-if="sErr" class="alert error" role="alert">{{ sErr }}</div>
        <div v-if="sOk" class="alert ok" role="status">{{ sOk }}</div>
        <form novalidate @submit.prevent="addSupplier">
          <div class="field"><label for="s-name">Supplier name</label><input id="s-name" v-model="sf.name" /></div>
          <div class="field"><label for="s-c">Country code (optional)</label><input id="s-c" v-model="sf.country" maxlength="2" style="max-width: 6rem" /></div>
          <button type="submit">Add supplier</button>
        </form>
      </section>
      <section class="card" aria-labelledby="lnk-h">
        <h2 id="lnk-h" style="margin-top: 0">Link a supplier to an item</h2>
        <p class="small muted">For an item SAP does not have, give a description and it is created as "not in SAP".</p>
        <div v-if="lErr" class="alert error" role="alert">{{ lErr }}</div>
        <div v-if="lOk" class="alert ok" role="status">{{ lOk }}</div>
        <form novalidate @submit.prevent="addLink">
          <div class="field"><label for="l-sup">Supplier</label>
            <select id="l-sup" v-model="lf.lifnr"><option value="">Choose a supplier</option><option v-for="s in suppliers" :key="s.lifnr" :value="s.lifnr">{{ s.name }} ({{ s.lifnr }})</option></select>
          </div>
          <div class="field"><label for="l-m">Item number</label><input id="l-m" v-model="lf.matnr" inputmode="numeric" /></div>
          <div class="field"><label for="l-d">Description (only for a new item)</label><input id="l-d" v-model="lf.description" /></div>
          <button type="submit">Link</button>
        </form>
      </section>
    </div>
  </div>
</template>
