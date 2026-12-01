import { AdminHeader } from "@/components/admin/admin-header";
import { UserList } from "@/components/admin/user-list";
import { adminApi } from "@/lib/admin/api";
import type { AdminStats, AdminUser } from "@/lib/api/types";

const PAGE_SIZE = 25;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const [{ data: stats }, { data: users, meta }] = await Promise.all([
    adminApi<AdminStats>("/admin/stats"),
    adminApi<AdminUser[]>("/admin/users", {
      query: { search: q || undefined, page, pageSize: PAGE_SIZE },
    }),
  ]);
  const totals = [
    ["Users", stats.users],
    ["New this week", stats.newUsers],
    ["Logged in", stats.loggedInUsers],
    ["Pantries", stats.pantries],
    ["Custom foods", stats.customFoods],
  ] as const;

  return (
    <>
      <AdminHeader email={stats.email} current="/admin" />
      <dl className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {totals.map(([label, value]) => (
          <div
            key={label}
            className="rounded-lg border border-border bg-card p-4 shadow-card"
          >
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-display text-2xl font-semibold">
              {value.toLocaleString("en-US")}
            </dd>
          </div>
        ))}
      </dl>
      <UserList
        users={users}
        meta={
          meta ?? { page, pageSize: PAGE_SIZE, totalItems: 0, totalPages: 1 }
        }
        query={q}
      />
    </>
  );
}
