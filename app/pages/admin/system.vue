<script setup lang="ts">
useHead({ title: "System" });

type Sys = {
  import: { id: number; ts: string; actor: string; summary: Record<string, number>; issues: { kind: string; detail: string; ref: string | null }[] } | null;
  importConfigured: boolean;
  submissions: Record<string, number>;
  audit: { ok: boolean; checked: number; brokenAt: number | null };
  ai: { configured: boolean; model: string; spentTodayUsd: number; dailyCapUsd: number; perUserPerHour: number };
  backups: { name: string; bytes: number; modified: string }[];
  settings: { timezone: string; largeChangePct: number; cookieSecure: boolean; sessionTtlHours: number };
};

const sys = ref<Sys | null>(null);
const error = ref("");
const notice = ref("");
const busy = ref("");

async function load() {
  try {
    sys.value = await api<Sys>("/api/admin/system");
  } catch (e) {
    error.value = toFailure(e).message;
  }
}

async function runImport() {
  busy.value = "import";
  error.value = notice.value = "";
  try {
    const r = await api<{ summary: Record<string, number> }>("/api/admin/import", { method: "POST", body: {} });
    notice.value = `Import finished: ${r.summary.products} products, ${r.summary.items} items, ${r.summary.conditions} SAP prices, ${r.summary.confirmedInSap} submission(s) now confirmed in SAP.`;
    await load();
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    busy.value = "";
  }
}

async function backup() {
  busy.value = "backup";
  error.value = notice.value = "";
  try {
    const r = await api<{ name: string }>("/api/admin/backup", { method: "POST", body: {} });
    notice.value = `Backup ${r.name} made.`;
    await load();
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    busy.value = "";
  }
}

onMounted(load);
</script>

<template>
  <div>
    <h1>System</h1>
    <div v-if="error" class="alert error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert ok" role="status">{{ notice }}</div>
    <p v-if="!sys && !error" role="status">Loading...</p>

    <template v-if="sys">
      <div class="stats">
        <div class="stat card"><span class="small muted">Waiting for approval</span><span class="v">{{ sys.submissions.pending ?? 0 }}</span></div>
        <div class="stat card"><span class="small muted">Approved</span><span class="v">{{ sys.submissions.approved ?? 0 }}</span></div>
        <div class="stat card"><span class="small muted">Rejected</span><span class="v">{{ sys.submissions.rejected ?? 0 }}</span></div>
        <div class="stat card">
          <span class="small muted">Audit trail</span>
          <span class="v">{{ sys.audit.ok ? "Intact" : "BROKEN" }}</span>
          <span class="small">{{ sys.audit.checked }} entries checked<template v-if="!sys.audit.ok"> (broken at #{{ sys.audit.brokenAt }})</template></span>
        </div>
      </div>

      <section class="card" aria-labelledby="imp-h">
        <h2 id="imp-h" style="margin-top: 0">SAP import (read only)</h2>
        <p class="muted small">Reads the exported files. Run it again after each new SAP export so items, prices, BOM costs and "in SAP" ticks stay in step. Nothing is written to SAP.</p>
        <button type="button" :disabled="busy === 'import' || !sys.importConfigured" @click="runImport">{{ busy === "import" ? "Importing..." : "Run import now" }}</button>
        <p v-if="!sys.importConfigured" class="alert warn">LEGACY_EXPORT_DIR is not set on the server.</p>
        <template v-if="sys.import">
          <p class="small">Last run #{{ sys.import.id }} on {{ when(sys.import.ts) }} by {{ sys.import.actor }}: {{ sys.import.summary.products }} products, {{ sys.import.summary.items }} items, {{ sys.import.summary.suppliers }} suppliers, {{ sys.import.summary.conditions }} SAP prices, {{ sys.import.summary.oldBoms }} old BOM files.</p>
          <h3>Flagged by the import ({{ sys.import.issues.length }})</h3>
          <p v-if="!sys.import.issues.length" class="muted">Nothing flagged.</p>
          <ul v-else class="small">
            <li v-for="(i, n) in sys.import.issues" :key="n"><strong>{{ i.kind }}</strong>: {{ i.detail }} <span v-if="i.ref" class="muted">({{ i.ref }})</span></li>
          </ul>
        </template>
      </section>

      <div class="grid two">
        <section class="card" aria-labelledby="bk-h">
          <h2 id="bk-h" style="margin-top: 0">Backups</h2>
          <button type="button" :disabled="busy === 'backup'" @click="backup">{{ busy === "backup" ? "Working..." : "Back up now" }}</button>
          <p v-if="!sys.backups.length" class="muted">No backup yet.</p>
          <ul v-else class="small">
            <li v-for="b in sys.backups" :key="b.name">{{ b.name }}, {{ Math.round(b.bytes / 1024) }} KB, {{ when(b.modified) }}</li>
          </ul>
          <p class="small muted">Restore is done on the server with the restore script while the app is stopped. See the runbook.</p>
        </section>
        <section class="card" aria-labelledby="ai-h">
          <h2 id="ai-h" style="margin-top: 0">AI</h2>
          <p>{{ sys.ai.configured ? "Set up" : "Not set up (data-only answers)" }}. Model: {{ sys.ai.model }}.</p>
          <p>Spent today: ${{ sys.ai.spentTodayUsd }} of ${{ sys.ai.dailyCapUsd }}. Each person: {{ sys.ai.perUserPerHour }} answers an hour.</p>
          <h3>Settings</h3>
          <p class="small">Time zone {{ sys.settings.timezone }}. Large change flag above {{ sys.settings.largeChangePct }}%. Sessions {{ sys.settings.sessionTtlHours }} h. Secure cookies {{ sys.settings.cookieSecure ? "on" : "off" }}.</p>
        </section>
      </div>
    </template>
  </div>
</template>
