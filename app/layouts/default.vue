<script setup lang="ts">
type Note = { id: number; createdAt: string; message: string; read: boolean };

const { user, logout } = useAuth();
const route = useRoute();
const notes = ref<Note[]>([]);
const open = ref(false);

const links = computed(() => {
  switch (user.value?.role) {
    case "supplier":
      return [
        { to: "/supplier/submit", text: "New price" },
        { to: "/supplier/history", text: "My submissions" },
      ];
    case "item_manager":
      return [
        { to: "/manager/queue", text: "Approval queue" },
        { to: "/manager/exports", text: "SAP export" },
        { to: "/procurement", text: "Re-costing" },
      ];
    case "procurement":
      return [{ to: "/procurement", text: "Re-costing" }];
    case "admin":
      return [
        { to: "/admin/users", text: "Accounts" },
        { to: "/admin/system", text: "System" },
        { to: "/admin/audit", text: "Audit trail" },
      ];
    default:
      return [];
  }
});

const unread = computed(() => notes.value.filter((n) => !n.read).length);

async function loadNotes() {
  if (!user.value || user.value.mustChangePassword) return;
  try {
    notes.value = (await api<{ notifications: Note[] }>("/api/notifications")).notifications;
  } catch {
    notes.value = [];
  }
}

async function toggle() {
  open.value = !open.value;
  if (open.value && unread.value) {
    try {
      await api("/api/notifications", { method: "POST", body: {} });
    } catch {
      return;
    }
    notes.value = notes.value.map((n) => ({ ...n, read: true }));
  }
}

async function out() {
  await logout();
  open.value = false;
  await navigateTo("/login");
}

watch(() => route.fullPath, () => {
  open.value = false;
  loadNotes();
});
onMounted(loadNotes);

useHead({ titleTemplate: (t) => (t ? `${t} | Supplier Price Submission` : "Supplier Price Submission") });
</script>

<template>
  <div>
    <a class="skip" href="#main">Skip to main content</a>
    <header class="topbar">
      <div class="inner">
        <span class="brand">Supplier Price Submission</span>
        <nav v-if="user" aria-label="Main">
          <NuxtLink v-for="l in links" :key="l.to" :to="l.to">{{ l.text }}</NuxtLink>
        </nav>
        <div v-if="user" class="who">
          <button type="button" class="secondary" :aria-expanded="open" aria-controls="notes-panel" @click="toggle">
            Messages<span v-if="unread"> ({{ unread }} new)</span>
          </button>
          <span>{{ user.displayName }} <span class="small">({{ ROLE_TEXT[user.role] }})</span></span>
          <NuxtLink to="/account/password" class="small" style="color: #fff">Change password</NuxtLink>
          <button type="button" @click="out">Sign out</button>
        </div>
      </div>
      <div v-if="open" id="notes-panel" class="panel" role="region" aria-label="Messages">
        <p v-if="!notes.length" class="muted">No messages yet.</p>
        <ul v-else>
          <li v-for="n in notes" :key="n.id">
            <div>{{ n.message }}</div>
            <div class="small muted">{{ when(n.createdAt) }}</div>
          </li>
        </ul>
      </div>
    </header>
    <main id="main" tabindex="-1">
      <slot />
    </main>
  </div>
</template>
