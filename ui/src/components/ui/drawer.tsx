"use client"

// shadcn's Drawer API (Drawer, DrawerContent, DrawerHeader, DrawerFooter, DrawerTitle, DrawerDescription, DrawerClose)
// on Radix Dialog. shadcn ships the drawer on vaul (and its Base UI version on @base-ui/react's drawer); both move
// the panel with translate3d, which the 2D rule (invariant 7, scripts/check-source.mjs) bans. This keeps the API
// and look, slides in plane with the theme's 2D keyframes, and drags down to dismiss from the handle with the
// 2D `translate` property. Because it is a Radix Dialog, DialogClose, DialogTitle and DialogDescription work inside it.
import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { usePortalContainer } from "@/lib/portal"

function Drawer({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="drawer" {...props} />
}

function DrawerTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="drawer-trigger" {...props} />
}

function DrawerPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  const container = usePortalContainer()
  return <DialogPrimitive.Portal data-slot="drawer-portal" container={container} {...props} />
}

function DrawerClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="drawer-close" {...props} />
}

function DrawerOverlay({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="drawer-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=open]:animate-in",
        className
      )}
      {...props}
    />
  )
}

// Past this many pixels, or a quick flick, a drag on the handle closes the drawer.
const dismissDistance = 96
const dismissVelocity = 0.5

function DrawerContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content>) {
  const panel = React.useRef<HTMLDivElement>(null)
  const close = React.useRef<HTMLButtonElement>(null)
  const drag = React.useRef<{ y: number; t: number; id: number } | null>(null)

  const move = (offset: number) => {
    if (panel.current) panel.current.style.translate = offset ? `0 ${offset}px` : ""
  }
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    drag.current = { y: event.clientY, t: event.timeStamp, id: event.pointerId }
    event.currentTarget.setPointerCapture(event.pointerId)
    if (panel.current) panel.current.style.transition = "none"
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === event.pointerId) move(Math.max(0, event.clientY - drag.current.y))
  }
  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (start?.id !== event.pointerId) return
    drag.current = null
    const offset = Math.max(0, event.clientY - start.y)
    const velocity = offset / Math.max(1, event.timeStamp - start.t)
    if (panel.current) panel.current.style.transition = ""
    if (offset > dismissDistance || (offset > 16 && velocity > dismissVelocity)) {
      close.current?.click()
      // Closing can mean a step back inside the dialog (the review queue's open request). The panel then stays,
      // so it returns to its place; a drawer that is closing keeps its offset and slides on from there.
      requestAnimationFrame(() => { if (panel.current?.dataset.state === "open") move(0) })
    } else move(0)
  }

  return (
    <DrawerPortal>
      <DrawerOverlay />
      <DialogPrimitive.Content
        ref={panel}
        data-slot="drawer-content"
        className={cn(
          "group/drawer fixed inset-x-0 bottom-0 z-50 flex max-h-[calc(100svh-3rem)] flex-col rounded-t-2xl border-t bg-background transition-[translate] duration-200 ease-out data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=open]:duration-300",
          className
        )}
        {...props}
      >
        <div
          data-slot="drawer-handle"
          aria-hidden
          className="flex shrink-0 cursor-grab touch-none justify-center pt-3 pb-1 active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          <span className="h-1.5 w-[100px] rounded-full bg-white/[0.14] transition-colors group-hover/drawer:bg-white/25" />
        </div>
        <DialogPrimitive.Close ref={close} tabIndex={-1} aria-hidden className="hidden" />
        {children}
      </DialogPrimitive.Content>
    </DrawerPortal>
  )
}

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="drawer-header" className={cn("flex flex-col gap-1.5 p-4 text-left", className)} {...props} />
}

function DrawerFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="drawer-footer" className={cn("mt-auto flex flex-col gap-2 p-4", className)} {...props} />
}

function DrawerTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title data-slot="drawer-title" className={cn("font-semibold text-foreground", className)} {...props} />
}

function DrawerDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description data-slot="drawer-description" className={cn("text-sm text-muted-foreground", className)} {...props} />
}

export {
  Drawer,
  DrawerPortal,
  DrawerOverlay,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
}
