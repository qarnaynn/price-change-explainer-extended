<script setup lang="ts">
useHead({ title: "Sign in" });
const route = useRoute();
const { login } = useAuth();
const username = ref("");
const password = ref("");
const error = ref("");
const busy = ref(false);

async function submit() {
  error.value = "";
  if (!username.value.trim() || !password.value) {
    error.value = "Enter your username and password.";
    return;
  }
  busy.value = true;
  try {
    const u = await login(username.value.trim(), password.value);
    const next = typeof route.query.next === "string" && route.query.next.startsWith("/") && !route.query.next.startsWith("//") ? route.query.next : null;
    await navigateTo(u.mustChangePassword ? "/account/password" : next ?? homeFor(u.role));
  } catch (e) {
    error.value = toFailure(e).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="login card">
    <h1>Sign in</h1>
    <p class="muted">Use the account the administrator gave you.</p>
    <form novalidate @submit.prevent="submit">
      <div v-if="error" class="alert error" role="alert">{{ error }}</div>
      <div class="field">
        <label for="username">Username</label>
        <input id="username" v-model="username" autocomplete="username" autocapitalize="none" spellcheck="false" required />
      </div>
      <div class="field">
        <label for="password">Password</label>
        <input id="password" v-model="password" type="password" autocomplete="current-password" required />
      </div>
      <button type="submit" :disabled="busy">{{ busy ? "Signing in..." : "Sign in" }}</button>
    </form>
  </div>
</template>
