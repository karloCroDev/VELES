"use client";

import * as React from "react";
import Link from "next/link";
import { Button, MaterialIcon } from "@/components/ui";
import { FilterTab, FilterTabs } from "@/components/domain";
import { cn } from "@/lib/utils";
import type { ClientNotification } from "./data";

export function ClientNotificationsList({ notifications }: { notifications: ClientNotification[] }) {
  // TODO(backend): persist read state per Client session.
  const [items, setItems] = React.useState(notifications);
  const [onlyUnread, setOnlyUnread] = React.useState(false);
  const unread = items.filter((n) => n.unread).length;
  const visible = onlyUnread ? items.filter((n) => n.unread) : items;

  const markRead = (id: string) => setItems((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));

  return (
    <>
      <div className="flex w-full flex-wrap items-center gap-2 border-b border-hairline-soft pb-3">
        <FilterTabs className="flex-1">
          <FilterTab label="Sve" count={items.length} active={!onlyUnread} onClick={() => setOnlyUnread(false)} />
          <FilterTab label="Nepročitane" count={unread} active={onlyUnread} onClick={() => setOnlyUnread(true)} />
        </FilterTabs>
        <Button
          type="button"
          variant="tertiary"
          size="tertiary"
          disabled={unread === 0}
          onClick={() => setItems((prev) => prev.map((n) => ({ ...n, unread: false })))}
        >
          <MaterialIcon name="done_all" size="sm" />
          Označi sve kao pročitano
        </Button>
      </div>

      {visible.length === 0 ? (
        <p className="w-full rounded-md border border-hairline bg-surface-card px-6 py-12 text-center type-body-xs text-mute">
          Nemate nepročitanih obavijesti.
        </p>
      ) : (
        <ul className="flex w-full flex-col overflow-hidden rounded-md border border-hairline bg-surface-card">
          {visible.map((n) => {
            const body = (
              <>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-hairline-soft bg-surface-soft text-ink">
                  <MaterialIcon name={n.icon} size="sm" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn("type-body-sm text-ink", n.unread && "font-semibold")}>{n.title}</span>
                  <span className="type-body-xs text-body">{n.body}</span>
                  <span className="type-caption-sm text-mute">{n.time}</span>
                </span>
                {n.unread ? (
                  <span className="mt-2 size-2 shrink-0 rounded-full bg-accent-blue" aria-label="Nepročitano" role="img" />
                ) : null}
              </>
            );
            return (
              <li key={n.id} className="border-b border-hairline-soft last:border-b-0">
                {n.href ? (
                  <Link
                    href={n.href}
                    onClick={() => markRead(n.id)}
                    className="flex w-full items-start gap-3 px-4 py-4 hover:bg-surface-doc focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[rgba(59,130,246,0.5)] md:px-6"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex w-full items-start gap-3 px-4 py-4 md:px-6">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
