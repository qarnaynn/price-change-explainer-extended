const ROLE_AREAS: Record<string, Role[]> = {
  "/supplier": ["supplier"],
  "/manager": ["item_manager"],
  "/procurement": ["procurement", "item_manager"],
  "/admin": ["admin"],
};

export default defineNuxtRouteMiddleware(async (to) => {
  const { user, loaded, refresh } = useAuth();
  if (!loaded.value) await refresh();
  if (to.path === "/login") {
    if (user.value && !user.value.mustChangePassword) return navigateTo(homeFor(user.value.role));
    return;
  }
  if (!user.value) return navigateTo({ path: "/login", query: to.path === "/" ? {} : { next: to.fullPath } });
  if (user.value.mustChangePassword && to.path !== "/account/password") return navigateTo("/account/password");
  if (to.path === "/") return navigateTo(homeFor(user.value.role));
  for (const [prefix, roles] of Object.entries(ROLE_AREAS)) {
    if (to.path === prefix || to.path.startsWith(prefix + "/")) {
      if (!roles.includes(user.value.role)) return navigateTo(homeFor(user.value.role));
    }
  }
});
