"use client";

import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import { adminDeleteUser, adminLogoutUser } from "@/lib/actions/admin";
import type { AdminUser, PaginationMeta } from "@/lib/api/types";

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export function UserList({
  users,
  meta,
  query,
}: {
  users: AdminUser[];
  meta: PaginationMeta;
  query: string;
}) {
  const [loggingOut, setLoggingOut] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState<AdminUser | null>(null);
  const { pending, run } = useAction();

  const pageHref = (page: number) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (page > 1) params.set("page", String(page));
    const qs = params.toString();
    return qs ? `/admin?${qs}` : "/admin";
  };

  return (
    <section aria-labelledby="users-heading">
      <h2
        id="users-heading"
        className="mb-3 font-display text-xl font-semibold"
      >
        Users
      </h2>
      <form action="/admin" className="mb-4 flex gap-2">
        <Input
          key={query}
          type="search"
          name="q"
          aria-label="Search users"
          placeholder="Name or email"
          defaultValue={query}
          maxLength={100}
        />
        <Button type="submit" variant="outline" className="shrink-0">
          <Search aria-hidden="true" />
          Search
        </Button>
      </form>

      {users.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground">
          {query ? `No users match “${query}”.` : "No users here."}
        </p>
      ) : (
        <ul
          aria-label="Users"
          className="divide-y divide-border rounded-lg border border-border bg-card shadow-card"
        >
          {users.map((user) => (
            <li
              key={user.userId}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-medium break-words">
                  {user.firstName} {user.lastName}
                </p>
                <p className="text-sm break-all text-muted-foreground">
                  {user.email}
                </p>
                <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span>
                    Joined{" "}
                    {new Date(user.createdAt).toLocaleDateString("en-US", {
                      dateStyle: "medium",
                      timeZone: "UTC",
                    })}
                  </span>
                  <span>
                    · {plural(user.ownedPantries, "pantry", "pantries")}
                  </span>
                  {user.password ? <Badge>Password</Badge> : null}
                  {user.google ? <Badge>Google</Badge> : null}
                  {user.activeSessions > 0 ? (
                    <Badge variant="success">
                      {plural(user.activeSessions, "login", "logins")}
                    </Badge>
                  ) : null}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending || user.activeSessions === 0}
                  aria-label={`Log out ${user.email}`}
                  onClick={() => setLoggingOut(user)}
                >
                  <LogOut aria-hidden="true" />
                  Log out
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                  disabled={pending}
                  aria-label={`Delete ${user.email}`}
                  onClick={() => setDeleting(user)}
                >
                  <Trash2 aria-hidden="true" />
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {meta.totalPages > 1 ? (
        <nav
          aria-label="Pages"
          className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground"
        >
          <p>
            Page {meta.page} of {meta.totalPages} · {meta.totalItems} users
          </p>
          <div className="flex gap-2">
            {meta.page > 1 ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={pageHref(Math.min(meta.page - 1, meta.totalPages))}>
                  <ChevronLeft aria-hidden="true" />
                  Previous
                </Link>
              </Button>
            ) : null}
            {meta.page < meta.totalPages ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={pageHref(meta.page + 1)}>
                  Next
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
          </div>
        </nav>
      ) : null}

      <ConfirmDialog
        open={loggingOut !== null}
        onOpenChange={(open) => (open ? null : setLoggingOut(null))}
        title={`Log out ${loggingOut?.email ?? "this user"}?`}
        description="They'll be logged out on all of their devices. They can log in again."
        confirmLabel="Log out"
        onConfirm={() => {
          const user = loggingOut;
          setLoggingOut(null);
          if (!user) return;
          run(() => adminLogoutUser(user.userId), {
            success: `Logged out ${user.email}`,
          });
        }}
      />
      <DeleteUserDialog
        key={deleting?.userId ?? "none"}
        user={deleting}
        onClose={() => setDeleting(null)}
        onDelete={(user) => {
          setDeleting(null);
          run(() => adminDeleteUser(user.userId), {
            success: `Deleted ${user.email}`,
          });
        }}
      />
    </section>
  );
}

/** Deleting can't be undone, so the email has to be typed. */
function DeleteUserDialog({
  user,
  onClose,
  onDelete,
}: {
  user: AdminUser | null;
  onClose: () => void;
  onDelete: (user: AdminUser) => void;
}) {
  const [typed, setTyped] = useState("");
  const matches = typed.trim().toLowerCase() === user?.email;

  return (
    <Dialog
      open={user !== null}
      onOpenChange={(open) => (open ? null : onClose())}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete this account?</DialogTitle>
          <DialogDescription>
            This deletes{" "}
            <span className="font-medium break-all text-foreground">
              {user?.email}
            </span>
            , the {plural(user?.ownedPantries ?? 0, "pantry", "pantries")} they
            own (for everyone who shares them) and the foods they created. It
            can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (user && matches) onDelete(user);
          }}
        >
          <FormField id="delete-email" label="Type their email to confirm">
            <Input
              value={typed}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(event) => setTyped(event.target.value)}
            />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={!matches}>
              Delete account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
