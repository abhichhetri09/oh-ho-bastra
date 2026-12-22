"use client";

import { useState } from "react";
import { ListIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { AdminAccount, AdminNav } from "./admin-nav";
import { Brand } from "@/components/brand/brand";

/** The sidebar as a sheet, below the lg breakpoint. */
export function AdminMobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" />
        }
      >
        <ListIcon className="size-5" />
        <span className="sr-only">Open admin menu</span>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="w-72 gap-0 bg-sidebar p-0 text-sidebar-foreground"
      >
        <div className="flex flex-col gap-2.5 border-b border-sidebar-border px-5 pt-6 pb-5">
          <SheetTitle className="font-serif text-[1.45rem] leading-none font-normal whitespace-nowrap in-data-[headline=wide]:text-[1.15rem]">
            <Brand />
          </SheetTitle>
          <span className="eyebrow w-fit rounded-control border border-sidebar-border px-1.5 py-0.5 !text-[0.5625rem]">
            Admin
          </span>
        </div>
        {/* Scrolls on short screens, like the desktop sidebar. */}
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-8 overflow-y-auto overscroll-contain py-6">
          <AdminNav onNavigate={() => setOpen(false)} />
          <AdminAccount onNavigate={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
