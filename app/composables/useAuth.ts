export type Role = "supplier" | "item_manager" | "procurement" | "admin";
export type User = { id: number; username: string; displayName: string; role: Role; lifnr: string | null; mustChangePassword: boolean };

export const homeFor = (role: Role): string => ({ supplier: "/supplier/submit", item_manager: "/manager/queue", procurement: "/procurement", admin: "/admin/users" })[role];

export function useAuth() {
  const user = useState<User | null>("user", () => null);
  const loaded = useState<boolean>("user-loaded", () => false);

  async function refresh(): Promise<User | null> {
    try {
      const r = await api<{ user: User | null }>("/api/auth/me");
      user.value = r.user;
    } catch {
      user.value = null;
    }
    loaded.value = true;
    return user.value;
  }

  async function login(username: string, password: string): Promise<User> {
    const r = await api<{ user: User }>("/api/auth/login", { method: "POST", body: { username, password } });
    user.value = r.user;
    loaded.value = true;
    return r.user;
  }

  async function logout(): Promise<void> {
    try {
      await api("/api/auth/logout", { method: "POST", body: {} });
    } finally {
      user.value = null;
    }
  }

  return { user, loaded, refresh, login, logout };
}
