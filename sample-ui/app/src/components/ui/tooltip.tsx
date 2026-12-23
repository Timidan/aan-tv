import * as React from "react"
import { Tooltip as TooltipPrimitive } from "radix-ui"

// Radix tooltip as a slip of paper (.lk-tip).
function TooltipProvider({ delayDuration = 0, ...props }: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />
}
const Tooltip = TooltipPrimitive.Root
const TooltipTrigger = TooltipPrimitive.Trigger
function TooltipContent({ className = "", sideOffset = 8, collisionPadding = 10, ...props }: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return <TooltipPrimitive.Portal><TooltipPrimitive.Content sideOffset={sideOffset} collisionPadding={collisionPadding} className={`lk-tip ${className}`} {...props} /></TooltipPrimitive.Portal>
}
export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
