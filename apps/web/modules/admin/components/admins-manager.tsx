"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import {
  AddAdminBodySchema,
  type AdminUser,
  type AdminUserSort,
  type SortDir,
} from "@repo/types";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { adminAddAdmin, adminRemoveAdmin } from "@/lib/api/client";
import { getApiError } from "@/lib/api/errors";
import { cn } from "@/lib/utils";
import { formatOrderDate } from "@/modules/checkout/lib/orders";
import { useAuth } from "@/providers/auth-provider";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import { adminUsersSearch, type AdminUserFilters } from "../lib/order-filters";
import { rowClickIgnored } from "../lib/row-click";
import { useAdminAdmins } from "../queries";
import { PageNav } from "./page-nav";
import { SortableHead } from "./sortable-head";

const PATH = "/admin/settings/admins";
const COLUMNS = 4;

/**
 * Every registered account: make a shopper an admin by email or from the
 * list, and remove an admin (not yourself, never the last).
 */
export function AdminsManager({ initial }: { initial: AdminUserFilters }) {
  const me = useAuth((s) => s.user);
  const [filters, setFilters] = useState(initial);
  const [search, setSearch] = useState(initial.q);
  const debounced = useDebouncedValue(search.trim(), 300);
  const users = useAdminAdmins(filters);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AdminUser | null>(null);
  const router = useRouter();

  useEffect(() => {
    setFilters((f) =>
      f.q === debounced ? f : { ...f, q: debounced, page: 1 },
    );
  }, [debounced]);

  useEffect(() => {
    window.history.replaceState(null, "", PATH + adminUsersSearch(filters));
  }, [filters]);

  const outOfRange =
    users.isError &&
    getApiError(users.error)?.code === "INVALID_PAGE_PARAMETER";
  useEffect(() => {
    if (outOfRange && filters.page > 1) setFilters((f) => ({ ...f, page: 1 }));
  }, [outOfRange, filters.page]);

  const add = useAdminMutation({
    mutationFn: async (body: { email: string }) => {
      const { data } = await adminAddAdmin({ body, throwOnError: true });
      return data.data;
    },
    success: (admin) => `${admin.name} is now an admin`,
    failure: "Couldn't add the admin. Try again.",
    invalidate: [adminKeys.admins()],
    quietOnFieldErrors: true,
    onSuccess: () => {
      setEmail("");
      setError(null);
    },
  });

  const remove = useAdminMutation({
    mutationFn: async (admin: AdminUser) => {
      const { data } = await adminRemoveAdmin({
        path: { userID: admin.id },
        throwOnError: true,
      });
      return data.data;
    },
    success: (admin) => `${admin.name} is no longer an admin`,
    failure: "Couldn't remove the admin. Try again.",
    invalidate: [adminKeys.admins()],
    onSuccess: () => setRemoving(null),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (add.isPending) return;
    const parsed = AddAdminBodySchema.safeParse({ email: email.trim() });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email");
      return;
    }
    setError(null);
    add.mutate(parsed.data, {
      onError: (err) => {
        const api = getApiError(err);
        if (api?.errors?.length) setError(api.errors[0]!.message);
      },
    });
  }

  const rows = users.data?.data ?? [];
  const meta = users.data?.meta;
  const onlyOneAdmin = (meta?.admin_count ?? 0) <= 1;
  const sortProps = {
    sort: filters.sort,
    dir: filters.dir,
    onSort: (sort: AdminUserSort, dir: SortDir) =>
      setFilters((f) => ({ ...f, sort, dir, page: 1 })),
  };

  function openUser(user: AdminUser) {
    router.push(`/admin/customers/${user.id}`);
  }

  return (
    <div className="space-y-6">
      <form
        className="overflow-hidden rounded-panel border border-border bg-card"
        onSubmit={submit}
        noValidate
      >
        <div className="p-5 sm:p-6">
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="admin-email" className="text-[0.8125rem]">
              Add an admin
            </FieldLabel>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="admin-email"
                type="email"
                autoComplete="off"
                value={email}
                placeholder="their.account@email.com"
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                disabled={add.isPending}
                aria-invalid={Boolean(error)}
                className="h-10 sm:flex-1"
              />
              <Button type="submit" disabled={add.isPending || !email.trim()}>
                {add.isPending ? "Adding…" : "Make admin"}
              </Button>
            </div>
            {error ? (
              <FieldError className="animate-rise">{error}</FieldError>
            ) : (
              <FieldDescription className="text-xs">
                The email of an existing account. They get full access to the
                admin the next time they sign in (or within 15 minutes).
              </FieldDescription>
            )}
          </Field>
        </div>
      </form>

      <div className="space-y-3">
        <div className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name or email"
            aria-label="Search users"
            className="h-10 pl-9"
            maxLength={100}
          />
        </div>

        <div className="flex min-h-6 items-center justify-between gap-3">
          <p className="eyebrow" aria-live="polite">
            Users{meta ? ` · ${meta.total}` : ""}
          </p>
          {filters.q && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setFilters((f) => ({ ...f, page: 1, q: "" }));
              }}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-3" />
              Clear search
            </button>
          )}
        </div>

        <div
          className={cn(
            "overflow-hidden rounded-panel border border-border transition-opacity",
            users.isPlaceholderData && "opacity-60",
          )}
        >
          <Table className="min-w-[36rem]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <SortableHead
                  field="name"
                  label="User"
                  natural="asc"
                  {...sortProps}
                />
                <SortableHead
                  field="role"
                  label="Role"
                  natural="asc"
                  {...sortProps}
                />
                <SortableHead
                  field="joined"
                  label="Joined"
                  isDefault
                  {...sortProps}
                />
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.isPending ? (
                Array.from({ length: 6 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={COLUMNS}>
                      <Skeleton className="h-10" />
                    </TableCell>
                  </TableRow>
                ))
              ) : users.isError && !outOfRange ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={COLUMNS} className="py-16 text-center">
                    <p className="mb-4 text-sm text-muted-foreground">
                      The users couldn&apos;t load.
                    </p>
                    <Button variant="outline" onClick={() => users.refetch()}>
                      Try again
                    </Button>
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={COLUMNS} className="py-16 text-center">
                    <p className="font-serif text-2xl">
                      {filters.q ? "No users match." : "No users yet."}
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {filters.q
                        ? "Try part of a name or an email."
                        : "They appear here when they sign up."}
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((user) => {
                  const isMe = user.id === me?.id;
                  const isAdmin = user.role === "admin";
                  return (
                    <TableRow
                      key={user.id}
                      onClick={(e) => {
                        if (rowClickIgnored(e.target)) return;
                        openUser(user);
                      }}
                      className="group cursor-pointer"
                    >
                      <TableCell className="max-w-[18rem]">
                        <Link
                          href={`/admin/customers/${user.id}`}
                          className="block outline-none focus-visible:underline"
                        >
                          <span className="block truncate group-hover:underline">
                            {user.name}
                            {isMe && (
                              <span className="ml-2 font-normal text-muted-foreground no-underline">
                                (you)
                              </span>
                            )}
                          </span>
                          <span className="block truncate text-[0.6875rem] text-muted-foreground">
                            {user.email}
                          </span>
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {isAdmin ? "Admin" : "Customer"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatOrderDate(user.created_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        {isAdmin ? (
                          !isMe && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={onlyOneAdmin || remove.isPending}
                              onClick={(e) => {
                                e.stopPropagation();
                                setRemoving(user);
                              }}
                            >
                              Remove
                            </Button>
                          )
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={add.isPending}
                            onClick={(e) => {
                              e.stopPropagation();
                              add.mutate({ email: user.email });
                            }}
                          >
                            Make admin
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {meta && (
          <PageNav
            page={meta.page}
            totalPages={meta.total_pages}
            href={(page) => PATH + adminUsersSearch({ ...filters, page })}
            onPage={(page) => {
              setFilters((f) => ({ ...f, page }));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        )}
      </div>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this admin?"
        description={
          removing && (
            <>
              <span className="text-foreground">{removing.name}</span> becomes a
              regular customer and is signed out everywhere. Their orders and
              account stay.
            </>
          )
        }
        confirmLabel="Remove admin"
        pending={remove.isPending}
        pendingLabel="Removing…"
        onConfirm={() =>
          removing &&
          remove.mutate(removing, { onError: () => setRemoving(null) })
        }
      />
    </div>
  );
}
