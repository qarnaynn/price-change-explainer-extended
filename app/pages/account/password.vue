<script setup lang="ts">
useHead({ title: "Change password" });
const { user } = useAuth();
const current = ref("");
const next = ref("");
const again = ref("");
const errors = reactive<Record<string, string>>({});
const message = ref("");
const failure = ref("");
const busy = ref(false);

async function submit() {
  for (const k of Object.keys(errors)) delete errors[k];
  failure.value = "";
  message.value = "";
  if (next.value.length < 12) errors.next = "Use at least 12 characters.";
  else if (next.value !== again.value) errors.again = "The two new passwords are different.";
  if (!current.value) errors.current = "Enter your current password.";
  if (Object.keys(errors).length) return;
  busy.value = true;
  try {
    await api("/api/auth/password", { method: "POST", body: { current: current.value, next: next.value } });
    if (user.value) user.value = { ...user.value, mustChangePassword: false };
    message.value = "Password changed.";
    current.value = next.value = again.value = "";
    await navigateTo(homeFor(user.value!.role));
  } catch (e) {
    const f = toFailure(e);
    Object.assign(errors, f.fields);
    if (!Object.keys(f.fields).length) failure.value = f.message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="card" style="max-width: 480px">
    <h1>Change password</h1>
    <p v-if="user?.mustChangePassword" class="alert warn">Choose your own password before you continue.</p>
    <div v-if="failure" class="alert error" role="alert">{{ failure }}</div>
    <div v-if="message" class="alert ok" role="status">{{ message }}</div>
    <form novalidate @submit.prevent="submit">
      <div class="field" :class="{ invalid: errors.current }">
        <label for="current">Current password</label>
        <input id="current" v-model="current" type="password" autocomplete="current-password" :aria-describedby="errors.current ? 'e-current' : undefined" :aria-invalid="!!errors.current" />
        <FieldError id="e-current" :message="errors.current" />
      </div>
      <div class="field" :class="{ invalid: errors.next }">
        <label for="next">New password</label>
        <input id="next" v-model="next" type="password" autocomplete="new-password" aria-describedby="h-next" :aria-invalid="!!errors.next" />
        <p id="h-next" class="hint">At least 12 characters. A few random words work well.</p>
        <FieldError id="e-next" :message="errors.next" />
      </div>
      <div class="field" :class="{ invalid: errors.again }">
        <label for="again">New password again</label>
        <input id="again" v-model="again" type="password" autocomplete="new-password" :aria-invalid="!!errors.again" />
        <FieldError id="e-again" :message="errors.again" />
      </div>
      <button type="submit" :disabled="busy">{{ busy ? "Saving..." : "Change password" }}</button>
    </form>
  </div>
</template>
